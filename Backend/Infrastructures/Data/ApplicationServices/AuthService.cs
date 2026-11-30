using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Infrastructures.Data.Interfaces;
using Services.Core;
using Services.Requests.Auth;
using Services.Responses.Auth;
using Services.Exceptions;
using Services.Interfaces;
using Services.Options;
using Domains.Entities;
using Domains.Enums;

namespace Infrastructures.Data.ApplicationServices;

public class AuthService(
    IAuthRepository repository,
    IUnitOfWork unitOfWork,
    ITokenService tokenService,
    IOptions<JwtOptions> jwtOptions,
    ILogger<AuthService> logger,
    IMapper mapper) : IAuthService
{
    private readonly IAuthRepository _repository = repository;
    private readonly IUnitOfWork _unitOfWork = unitOfWork;
    private readonly ITokenService _tokenService = tokenService;
    private readonly JwtOptions _jwtOptions = jwtOptions.Value;
    private readonly ILogger<AuthService> _logger = logger;

    public async Task<UserResponse> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken = default)
    {
        var username = request.Username.Trim();

        if (username.ToLowerInvariant() is "superadmin" or "admin" or "user" or "active" or "disabled"
            or "paused" or "blocked" or "pending" or "pending_approval" or "rejected")
            throw new ValidationException("Username cannot be a role or account status.", new Dictionary<string, string[]>
            {
                ["username"] = ["Username cannot be a role or account status."],
            });

        // Username uniqueness only covers accounts that are not soft deleted.
        var nameTaken = await _repository.UsernameExistsAsync(username, cancellationToken);
        if (nameTaken)
            throw new ConflictException("Username is already taken.");

        var user = mapper.Map(request);

        _repository.AddUser(user);
        await using var tx = await _unitOfWork.BeginTransactionAsync(cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        _logger.LogInformation("User '{Username}' registered (id {UserId})", username, user.Id);
        return mapper.Map(user);
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default)
    {
        var user = await _repository.FindUserByUsernameAsync(request.Username.Trim(), cancellationToken);

        if (user is null
            || !string.Equals(request.Password, user.Password, StringComparison.Ordinal))
        {
            _logger.LogWarning("Failed login attempt for username '{Username}'", request.Username);
            throw new UnauthorizedAccessException("Invalid username or password.");
        }

        await using var tx = await _unitOfWork.BeginTransactionAsync(cancellationToken);
        user = await _repository.LockUserAsync(user.Id, cancellationToken)
            ?? throw new UnauthorizedAccessException("Invalid username or password.");
        if (user.Status is not (AccountStatus.Active or AccountStatus.PendingApproval or AccountStatus.Rejected or AccountStatus.Disabled))
            throw new ForbiddenException("Account is not active.");
        var now = DateTime.UtcNow;
        var activeTokens = await _repository.FindActiveRefreshTokensAsync(user.Id, now, cancellationToken);
        foreach (var active in activeTokens)
        {
            active.RevokedAt = now;
            active.RevokedReason = Constants.Auth.RevocationReasons.Replaced;
            active.RevokedBy = user.Id;
        }
        user.SessionId = Guid.NewGuid();
        var session = await IssueTokenPairAsync(user, cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return session;
    }

    public async Task<AuthResponse> RefreshAsync(string rawRefreshToken, CancellationToken cancellationToken = default)
    {
        var tokenHash = _tokenService.HashRefreshToken(rawRefreshToken);
        var token = await _repository.FindRefreshTokenAsync(tokenHash, cancellationToken);

        if (token is null)
            throw new UnauthorizedAccessException("Invalid refresh token.");

        await using var tx = await _unitOfWork.BeginTransactionAsync(cancellationToken);
        var user = await _repository.LockUserAsync(token.UserId, cancellationToken);
        await _repository.ReloadTokenAsync(token, cancellationToken);
        if (user is not null && (token.SessionId is null || token.SessionId != user.SessionId))
            throw new SessionReplacedException();
        if (user is null || user.Status is not (AccountStatus.Active or AccountStatus.PendingApproval or AccountStatus.Rejected or AccountStatus.Disabled) || token.SessionId is null)
            throw new UnauthorizedAccessException("Invalid refresh token.");

        var utcNow = DateTime.UtcNow;

        if (!token.IsActive(utcNow))
        {
            // Reuse revokes the user's active token family.
            _logger.LogWarning(
                "Refresh-token reuse detected for user {UserId}; revoking all active tokens", token.UserId);

            var activeTokens = await _repository.FindActiveRefreshTokensAsync(
                token.UserId, utcNow, cancellationToken);

            foreach (var active in activeTokens)
            {
                active.RevokedAt = utcNow;
                active.RevokedReason = Constants.Auth.RevocationReasons.ReuseDetected;
                active.RevokedBy = token.UserId;
            }

            await _unitOfWork.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
            throw new UnauthorizedAccessException("Invalid refresh token.");
        }

        // Rotation: revoke the presented token and issue a successor.
        var (rawToken, newHash) = _tokenService.CreateRefreshToken();
        var now = DateTime.UtcNow;

        token.RevokedAt = now;
        token.RevokedReason = Constants.Auth.RevocationReasons.Rotated;
        token.RevokedBy = user.Id;
        token.UpdatedAt = now;
        token.UpdatedBy = user.Id;

        _repository.AddRefreshToken(new RefreshToken
        {
            UserId = user.Id,
            SessionId = user.SessionId,
            TokenHash = newHash,
            ExpiresAt = now.AddDays(_jwtOptions.RefreshTokenDays),
            CreatedAt = now,
            CreatedBy = user.Id,
        });

        await _unitOfWork.SaveChangesAsync(cancellationToken);

        await tx.CommitAsync(cancellationToken);

        var (accessToken, _) = CreateAccessTokenFor(user);
        return new AuthResponse(accessToken, rawToken, mapper.Map(user));
    }

    public async Task LogoutAsync(Guid userId, string rawRefreshToken, CancellationToken cancellationToken = default)
    {
        var tokenHash = _tokenService.HashRefreshToken(rawRefreshToken);
        var token = await _repository.FindRefreshTokenAsync(tokenHash, cancellationToken);

        if (token is null || token.UserId != userId)
            return; // Logout is idempotent.

        if (token.RevokedAt is not null)
            return;

        var now = DateTime.UtcNow;
        token.RevokedAt = now;
        token.RevokedReason = Constants.Auth.RevocationReasons.Logout;
        token.RevokedBy = userId;
        token.UpdatedAt = now;
        token.UpdatedBy = userId;

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("User {UserId} logged out", userId);
    }

    private async Task<AuthResponse> IssueTokenPairAsync(User user, CancellationToken cancellationToken)
    {
        var utcNow = DateTime.UtcNow;
        var (rawToken, tokenHash) = _tokenService.CreateRefreshToken();

        _repository.AddRefreshToken(new RefreshToken
        {
            UserId = user.Id,
            SessionId = user.SessionId,
            TokenHash = tokenHash,
            ExpiresAt = utcNow.AddDays(_jwtOptions.RefreshTokenDays),
        });

        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var (accessToken, _) = CreateAccessTokenFor(user);
        return new AuthResponse(accessToken, rawToken, mapper.Map(user));
    }

    private (string, DateTime) CreateAccessTokenFor(User user) => _tokenService.CreateAccessToken(user);
}
