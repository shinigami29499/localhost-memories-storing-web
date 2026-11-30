using Domains.Entities;
using Services.Models.Collections;
using Services.Responses.Collections;

namespace Infrastructures.Data.Interfaces;

public interface ICollectionRepository
{
    Task<Collection?> LockCollectionAsync(Guid collectionId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<(Guid MediaId, Guid AlbumId)>> GetOwnedMembershipAsync(
        Guid ownerId, IReadOnlyCollection<Guid> mediaIds, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CollectionSource>> GetCollectionsPageAsync(
        Guid viewerId, string scope, Guid? mediaId, int limit, DateTime? cursorDate, Guid? cursorId, string? search,
        CancellationToken cancellationToken = default);
    Task<int> CountFeedCollectionsForDateAsync(
        DateOnly albumDate, DateTime dayStartUtc, DateTime dayEndUtc,
        CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CollectionSource>> GetOwnedCollectionsAsync(
        Guid ownerId, Guid? mediaId, CancellationToken cancellationToken = default);
    /// <summary>Collections owned by other users.</summary>
    Task<IReadOnlyList<CollectionSource>> GetPublicCollectionsAsync(
        Guid excludedOwnerId, Guid? mediaId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CollectionSource>> GetAllCollectionsAsync(
        Guid viewerId, Guid? mediaId, CancellationToken cancellationToken = default);
    Task<CollectionSource?> GetCollectionSourceAsync(
        Guid collectionId, Guid? viewerId, CancellationToken cancellationToken = default);
    Task<Collection?> FindCollectionAsync(Guid collectionId, CancellationToken cancellationToken = default);
    Task<Collection?> FindUploadDestinationAsync(
        Guid collectionId, CancellationToken cancellationToken = default);
    Task<CollectionFavorite?> FindCollectionFavoriteAsync(
        Guid userId, Guid collectionId, bool includeDeleted, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Guid>> GetCollectionMediaIdsPageAsync(
        Guid collectionId, int offset, int limit, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Guid>> GetCollectionMediaIdsPageAsync(
        Guid collectionId, int offset, int limit, string? mediaKind, CancellationToken cancellationToken = default);
    Task<long> CountCollectionMediaAsync(Guid collectionId, CancellationToken cancellationToken = default);
    Task<long> CountCollectionMediaAsync(
        Guid collectionId, string? mediaKind, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<MediaFile>> GetMediaFilesAsync(
        IReadOnlyCollection<Guid> mediaIds, CancellationToken cancellationToken = default);
    Task<bool> IsCollectionImageAsync(Guid collectionId, Guid mediaId, CancellationToken cancellationToken = default);
    Task<CollectionMedia?> FindCollectionMediaAsync(
        Guid collectionId, Guid mediaId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CollectionMedia>> GetCollectionMediaEntriesAsync(
        Guid collectionId, IReadOnlyCollection<Guid> mediaIds, bool includeDeleted,
        CancellationToken cancellationToken = default);
    Task DeleteCollectionMediaAsync(
        Guid collectionId, Guid actorId, DateTime utcNow, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<MediaFile>> GetOwnedAlbumMediaAsync(
        Guid collectionId, Guid ownerId, Guid[]? mediaIds, CancellationToken cancellationToken);
    Task RemoveCollectionMediaAsync(
        Guid collectionId, Guid[] mediaIds, Guid actorId, DateTime utcNow, CancellationToken cancellationToken);
    void AddCollection(Collection collection);
    void AddCollectionMedia(CollectionMedia collectionMedia);
    void AddCollectionFavorite(CollectionFavorite favorite);
    void AddCollectionLocationRequest(CollectionLocationRequest request);
    Task<IReadOnlyList<CollectionLocationRequestResponse>> GetLocationRequestsAsync(
        Guid ownerId, int limit, CancellationToken cancellationToken = default);
}
