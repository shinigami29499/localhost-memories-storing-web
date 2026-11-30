using Services.Models.Collections;
using Services.Models.Users;

namespace Services.Mappings;

internal static class CollectionMappings
{
    internal static CollectionDto ToDto(CollectionSource source) => new(
        source.Collection.Id,
        source.Collection.Name,
        source.Collection.Caption,
        true,
        new UserSummaryDto(source.Owner.Id, source.Owner.Username, source.Owner.AvatarSeed),
        source.MediaCount,
        source.CustomPreviewMediaId ?? source.DefaultPreviewMediaId,
        source.CustomPreviewMediaId,
        source.ContainsMedia,
        source.Collection.CreatedAt)
    {
        ImageCount = source.ImageCount,
        VideoCount = source.VideoCount,
        Contributors = source.Contributors,
        AlbumDate = source.Collection.AlbumDate,
        IsFavorited = source.IsFavorited,
        BannerMediaId = source.CustomBannerMediaId ?? source.DefaultPreviewMediaId,
        CustomBannerMediaId = source.CustomBannerMediaId,
        Location = source.Collection.Latitude is { } latitude && source.Collection.Longitude is { } longitude
            ? new CollectionLocationDto(latitude, longitude) : null,
    };
}
