namespace Domains.Entities;

public class CollectionLocationRequest : AuditableEntity
{
    public Guid CollectionId { get; set; }
    public Collection Collection { get; set; } = null!;
    public Guid RequesterId { get; set; }
    public User Requester { get; set; } = null!;
}
