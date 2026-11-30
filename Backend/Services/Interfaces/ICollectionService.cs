using Services.Models.Collections;
using Services.Models.Media;
using Services.Requests.Collections;
using Services.Requests.Media;
using Services.Responses.Media;
using Services.Responses.Collections;

namespace Services.Interfaces;

public interface ICollectionService
{
    Task<CollectionMembershipResponse> GetOwnedMembershipAsync(
        Guid ownerId, CollectionMembershipRequest request, CancellationToken cancellationToken = default);
    Task<int> GetVisibleCollectionCountForDateAsync(
        Guid viewerId, DateOnly albumDate, int utcOffsetMinutes, CancellationToken cancellationToken = default);
    Task<CollectionPageResponse> GetCollectionsPageAsync(
        Guid viewerId, CollectionPageRequest request, bool isAdmin, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CollectionDto>> GetCollectionsAsync(
        Guid viewerId, CollectionListRequest request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CollectionDto>> GetCollectionsAsync(
        Guid viewerId, CollectionListRequest request, bool isAdmin, CancellationToken cancellationToken = default);
    Task<CollectionDto> GetCollectionAsync(
        Guid collectionId, Guid viewerId, CancellationToken cancellationToken = default);
    Task<CollectionDto> GetCollectionAsync(
        Guid collectionId, Guid viewerId, bool isAdmin, CancellationToken cancellationToken = default);
    Task SetCollectionFavoriteAsync(
        Guid collectionId, Guid userId, bool isFavorite, CancellationToken cancellationToken = default);
    Task<PagedMediaResponse<MediaFileDto>> GetCollectionMediaAsync(
        Guid collectionId, Guid viewerId, int offset, int limit, CancellationToken cancellationToken = default);
    Task<PagedMediaResponse<MediaFileDto>> GetCollectionMediaAsync(
        Guid collectionId, Guid viewerId, MediaPageRequest request, CancellationToken cancellationToken = default);
    Task<PagedMediaResponse<MediaFileDto>> GetCollectionMediaAsync(
        Guid collectionId, Guid viewerId, MediaPageRequest request, bool isAdmin, CancellationToken cancellationToken = default);
    Task<CollectionDto> CreateCollectionAsync(
        Guid ownerId, CreateCollectionRequest request, CancellationToken cancellationToken = default);
    Task<CollectionDto> UpdateCollectionAsync(
        Guid collectionId, Guid ownerId, UpdateCollectionRequest request, CancellationToken cancellationToken = default);
    Task<CollectionDto> UpdateCollectionCaptionAsync(
        Guid collectionId, Guid editorId, UpdateCollectionCaptionRequest request,
        CancellationToken cancellationToken = default);
    Task<CollectionLocationRequestResponse> RequestCollectionLocationAsync(
        Guid collectionId, Guid requesterId, string requesterUsername, bool isAdmin,
        CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CollectionLocationRequestResponse>> GetLocationRequestsAsync(
        Guid ownerId, CancellationToken cancellationToken = default);
    Task<CollectionDto> GetCollectionForAdminAsync(Guid collectionId, CancellationToken cancellationToken = default);
    Task DeleteCollectionAsync(Guid collectionId, Guid ownerId, CancellationToken cancellationToken = default);
    Task DeleteCollectionAsync(
        Guid collectionId, Guid actorId, bool isAdmin, CancellationToken cancellationToken = default);
    Task<CollectionDto> AddMediaAsync(
        Guid collectionId, Guid ownerId, Guid mediaId, CancellationToken cancellationToken = default);
    Task<CollectionDto> UpdateMediaBatchAsync(
        Guid collectionId, Guid ownerId, IReadOnlyCollection<Guid> mediaIds, bool add,
        CancellationToken cancellationToken = default);
    Task<CollectionDto> UploadPreviewImageAsync(
        Guid collectionId,
        Guid ownerId,
        Stream content,
        string originalFilename,
        long sizeHint,
        CancellationToken cancellationToken = default);
    Task<CollectionDto> RemoveMediaAsync(
        Guid collectionId, Guid ownerId, Guid mediaId, CancellationToken cancellationToken = default);
}
