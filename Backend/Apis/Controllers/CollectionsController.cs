using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Apis.Interfaces;
using Services.Interfaces;
using Services.Models.Collections;
using Services.Models.Media;
using Services.Requests.Collections;
using Services.Requests.Media;
using Services.Responses.Media;
using Services.Responses.Collections;
using Apis.Realtime;
using Microsoft.AspNetCore.SignalR;

namespace Apis.Controllers;

[ApiController]
[Route("api/library/album")]
[Route("api/collections")]
[Authorize]
public class CollectionsController(
    ICollectionService collectionService,
    ICurrentUserContext currentUser,
    IHubContext<NotificationsHub> notificationsHub,
    ILogger<CollectionsController> logger) : ControllerBase
{
    [HttpPost("membership/query")]
    public async Task<ActionResult<CollectionMembershipResponse>> GetOwnedMembershipAsync(
        CollectionMembershipRequest request, CancellationToken cancellationToken)
        => Ok(await collectionService.GetOwnedMembershipAsync(
            currentUser.RequireUserId(), request, cancellationToken));

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CollectionDto>>> GetCollectionsAsync(
        [FromQuery] CollectionListRequest request, CancellationToken cancellationToken)
    {
        if (string.Equals(request.Scope?.Trim(), CollectionListRequest.AdminScope, StringComparison.OrdinalIgnoreCase)
            && !currentUser.IsAdmin)
            return Forbid();
        return Ok(await collectionService.GetCollectionsAsync(
            currentUser.RequireUserId(), request, currentUser.IsAdmin, cancellationToken));
    }

    [HttpGet("page")]
    public async Task<ActionResult<CollectionPageResponse>> GetCollectionsPageAsync(
        [FromQuery] CollectionPageRequest request, CancellationToken cancellationToken)
    {
        if (string.Equals(request.Scope?.Trim(), CollectionListRequest.AdminScope, StringComparison.OrdinalIgnoreCase)
            && !currentUser.IsAdmin)
            return Forbid();
        return Ok(await collectionService.GetCollectionsPageAsync(
            currentUser.RequireUserId(), request, currentUser.IsAdmin, cancellationToken));
    }

    [HttpGet("date-count")]
    public async Task<ActionResult<CollectionDateCountResponse>> GetCollectionDateCountAsync(
        [FromQuery] DateOnly date, [FromQuery] int utcOffsetMinutes = 0, CancellationToken cancellationToken = default)
        => Ok(new CollectionDateCountResponse(await collectionService.GetVisibleCollectionCountForDateAsync(
            currentUser.RequireUserId(), date, utcOffsetMinutes, cancellationToken)));

    [HttpGet("{collectionId:guid}")]
    public async Task<ActionResult<CollectionDto>> GetCollectionAsync(
        Guid collectionId, CancellationToken cancellationToken)
        => Ok(await collectionService.GetCollectionAsync(
            collectionId, currentUser.RequireUserId(), currentUser.IsAdmin, cancellationToken));

    [HttpPost("{collectionId:guid}/favorite")]
    public async Task<IActionResult> FavoriteCollectionAsync(
        Guid collectionId, CancellationToken cancellationToken)
    {
        await collectionService.SetCollectionFavoriteAsync(
            collectionId, currentUser.RequireUserId(), true, cancellationToken);
        return NoContent();
    }

    [HttpGet("location-requests")]
    public async Task<ActionResult<IReadOnlyList<CollectionLocationRequestResponse>>> GetLocationRequestsAsync(
        CancellationToken cancellationToken)
        => Ok(await collectionService.GetLocationRequestsAsync(currentUser.RequireUserId(), cancellationToken));

    [HttpPost("{collectionId:guid}/location-request")]
    public async Task<IActionResult> RequestCollectionLocationAsync(
        Guid collectionId, CancellationToken cancellationToken)
    {
        var request = await collectionService.RequestCollectionLocationAsync(
            collectionId, currentUser.RequireUserId(), currentUser.RequireUsername(), currentUser.IsAdmin,
            cancellationToken);
        try
        {
            await notificationsHub.Clients.User(request.OwnerId.ToString())
                .SendAsync("AlbumLocationRequested", request, CancellationToken.None);
        }
        catch (Exception ex)
        {
            // The request is stored; the owner loads it when their client next connects.
            logger.LogWarning(ex, "Could not send realtime location request {RequestId}", request.EventId);
        }
        return NoContent();
    }

    [HttpDelete("{collectionId:guid}/favorite")]
    public async Task<IActionResult> UnfavoriteCollectionAsync(
        Guid collectionId, CancellationToken cancellationToken)
    {
        await collectionService.SetCollectionFavoriteAsync(
            collectionId, currentUser.RequireUserId(), false, cancellationToken);
        return NoContent();
    }

    [HttpGet("{collectionId:guid}/media")]
    public async Task<ActionResult<PagedMediaResponse<MediaFileDto>>> GetCollectionMediaAsync(
        Guid collectionId, [FromQuery] MediaPageRequest request, CancellationToken cancellationToken)
        => Ok(await collectionService.GetCollectionMediaAsync(
            collectionId, currentUser.RequireUserId(), request, currentUser.IsAdmin, cancellationToken));

    [HttpPost]
    public async Task<ActionResult<CollectionDto>> CreateCollectionAsync(
        CreateCollectionRequest request, CancellationToken cancellationToken)
    {
        var created = await collectionService.CreateCollectionAsync(
            currentUser.RequireUserId(), request, cancellationToken);
        await NotifyAlbumCreatedAsync(created);
        return Created($"/api/library/album/{created.Id}", created);
    }

    [HttpPut("{collectionId:guid}")]
    public async Task<ActionResult<CollectionDto>> UpdateCollectionAsync(
        Guid collectionId, UpdateCollectionRequest request, CancellationToken cancellationToken)
    {
        var userId = currentUser.RequireUserId();
        var updated = await collectionService.UpdateCollectionAsync(collectionId, userId, request, cancellationToken);
        await NotifyAlbumChangedAsync(updated, "updated");
        return Ok(updated);
    }

    private async Task NotifyAlbumChangedAsync(CollectionDto album, string action)
    {
        try
        {
            var payload = new { albumId = album.Id, albumName = album.Name, ownerId = album.Owner.Id,
                actorId = currentUser.RequireUserId(), username = currentUser.RequireUsername(), action };
            await notificationsHub.Clients.All.SendAsync("AlbumChanged", payload);
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Could not notify users about album {AlbumId}", album.Id);
        }
    }

    private async Task NotifyAlbumCreatedAsync(CollectionDto album)
    {
        try
        {
            await notificationsHub.Clients.All.SendAsync("PublicAlbumPublished", new
            {
                eventId = Guid.NewGuid(), albumId = album.Id, albumName = album.Name,
                ownerId = album.Owner.Id, username = album.Owner.Username, created = true,
                createdAt = DateTime.UtcNow,
            });
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Could not notify users about new album {AlbumId}", album.Id);
        }
    }

    [HttpPut("{collectionId:guid}/caption")]
    public async Task<ActionResult<CollectionDto>> UpdateCollectionCaptionAsync(
        Guid collectionId, UpdateCollectionCaptionRequest request, CancellationToken cancellationToken)
    {
        var album = await collectionService.UpdateCollectionCaptionAsync(collectionId, currentUser.RequireUserId(), request, cancellationToken);
        await NotifyAlbumChangedAsync(album, "updated");
        return Ok(album);
    }

    [HttpDelete("{collectionId:guid}")]
    public async Task<IActionResult> DeleteCollectionAsync(Guid collectionId, CancellationToken cancellationToken)
    {
        var album = currentUser.IsAdmin
            ? await collectionService.GetCollectionForAdminAsync(collectionId, cancellationToken)
            : await collectionService.GetCollectionAsync(collectionId, currentUser.RequireUserId(), cancellationToken);
        await collectionService.DeleteCollectionAsync(
            collectionId, currentUser.RequireUserId(), currentUser.IsAdmin, cancellationToken);
        await NotifyAlbumChangedAsync(album, "deleted");
        return NoContent();
    }

    [HttpPost("{collectionId:guid}/media")]
    public async Task<ActionResult<CollectionDto>> AddMediaAsync(
        Guid collectionId, AddCollectionMediaRequest request, CancellationToken cancellationToken)
    {
        var album = await collectionService.AddMediaAsync(collectionId, currentUser.RequireUserId(), request.MediaId, cancellationToken);
        await NotifyAlbumChangedAsync(album, "updated");
        return Ok(album);
    }

    [HttpPost("{collectionId:guid}/media/batch")]
    public Task<ActionResult<CollectionDto>> AddMediaBatchAsync(
        Guid collectionId, UpdateCollectionMediaBatchRequest request, CancellationToken cancellationToken)
        => UpdateMediaBatchAsync(collectionId, request, add: true, cancellationToken);

    [HttpPost("{collectionId:guid}/media/batch/remove")]
    public Task<ActionResult<CollectionDto>> RemoveMediaBatchAsync(
        Guid collectionId, UpdateCollectionMediaBatchRequest request, CancellationToken cancellationToken)
        => UpdateMediaBatchAsync(collectionId, request, add: false, cancellationToken);

    private async Task<ActionResult<CollectionDto>> UpdateMediaBatchAsync(
        Guid collectionId, UpdateCollectionMediaBatchRequest request, bool add, CancellationToken cancellationToken)
    {
        var album = await collectionService.UpdateMediaBatchAsync(
            collectionId, currentUser.RequireUserId(), request.MediaIds, add, cancellationToken);
        await NotifyAlbumChangedAsync(album, add ? "updated" : "media");
        return Ok(album);
    }

    [HttpPost("{collectionId:guid}/preview")]
    [Consumes("multipart/form-data")]
    public async Task<ActionResult<CollectionDto>> UploadPreviewImageAsync(
        Guid collectionId, IFormFile file, CancellationToken cancellationToken)
    {
        await using var content = file.OpenReadStream();
        var album = await collectionService.UploadPreviewImageAsync(
            collectionId,
            currentUser.RequireUserId(),
            content,
            file.FileName,
            file.Length,
            cancellationToken);
        await NotifyAlbumChangedAsync(album, "updated");
        return Ok(album);
    }

    [HttpDelete("{collectionId:guid}/media/{mediaId:guid}")]
    public async Task<ActionResult<CollectionDto>> RemoveMediaAsync(
        Guid collectionId, Guid mediaId, CancellationToken cancellationToken)
    {
        var album = await collectionService.RemoveMediaAsync(collectionId, currentUser.RequireUserId(), mediaId, cancellationToken);
        await NotifyAlbumChangedAsync(album, "media");
        return Ok(album);
    }
}
