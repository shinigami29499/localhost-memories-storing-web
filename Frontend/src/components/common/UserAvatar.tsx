import "./user-avatar.css";
import { LoadingImage } from "../ui/LoadingImage";

interface UserAvatarProps {
  user: { id: string; username?: string; avatarSeed?: string | null };
  className: string;
}

const avatarColors = ["#ff1744", "#ff9d00", "#00bd82", "#08a9e8", "#8c4dff", "#df20e9"];

export function getUserAvatarColor(userId: string) {
  const colorIndex = Array.from(userId).reduce((sum, character) => sum + character.charCodeAt(0), 0) % avatarColors.length;
  return avatarColors[colorIndex];
}

export function UserAvatar({ user, className }: UserAvatarProps) {
  const hasSavedAvatar = Boolean(user.avatarSeed);
  const seed = user.avatarSeed ?? user.id;
  const initials = (user.username ?? user.id).slice(0, 2).toUpperCase();

  return (
    <span
      className={`${className} user-avatar${hasSavedAvatar ? " user-avatar--saved" : " user-avatar--fallback"}`}
      style={{ "--user-avatar-color": getUserAvatarColor(user.id) } as React.CSSProperties}
      aria-hidden="true"
    >
      {hasSavedAvatar ? (
        <LoadingImage
          className="user-avatar__image"
          src={`https://api.dicebear.com/10.x/clay/svg?seed=${encodeURIComponent(seed)}`}
          alt=""
        />
      ) : initials}
    </span>
  );
}
