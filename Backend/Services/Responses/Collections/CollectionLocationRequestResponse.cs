namespace Services.Responses.Collections;

public sealed record CollectionLocationRequestResponse(
    Guid EventId,
    Guid AlbumId,
    string AlbumName,
    Guid OwnerId,
    Guid ActorId,
    string Username,
    DateTime CreatedAt)
{
    public string Type => "location-request";
    public bool Created => false;
}
