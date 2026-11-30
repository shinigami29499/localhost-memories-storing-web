using System.ComponentModel.DataAnnotations;

namespace Services.Requests.Collections;

/// <summary>Replaces editable fields; a null preview restores the default preview.</summary>
public record UpdateCollectionRequest(
    [Required, MinLength(1), MaxLength(CreateCollectionRequest.MaxNameLength)]
    string Name,
    bool IsPublic,
    Guid? PreviewMediaId)
{
    [MaxLength(CreateCollectionRequest.MaxCaptionLength)]
    public string? Caption { get; init; }
    public CollectionBannerUpdate? Banner { get; init; }
    public CollectionLocationUpdate? Location { get; init; }
}

public sealed record CollectionBannerUpdate(Guid? MediaId);
public sealed record CollectionLocationUpdate(
    [Required, Range(-90, 90)] double? Latitude,
    [Required, Range(-180, 180)] double? Longitude);
