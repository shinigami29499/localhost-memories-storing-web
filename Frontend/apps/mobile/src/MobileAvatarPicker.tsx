import { useId, useRef, type TouchEvent } from "react";
import { Check } from "lucide-react";
import { UserAvatar } from "@/components/common/UserAvatar";
import { Pagination } from "@/components/ui/Pagination";
import { ApiError } from "@/services/api";
import type { AuthUser } from "@/features/auth/types";
import { useAvatarPicker } from "@/features/users/hooks/useAvatarPicker";
import { useMobileMenuAction } from "./layout/MobileMenuAction";
import "./mobile-avatar-picker.css";

const AVATAR_SET_COUNT = 100;
const SWIPE_DISTANCE = 40;

function savedAvatarBatch(user: AuthUser) {
  const prefix = `${user.id}:avatar:`;
  if (!user.avatarSeed?.startsWith(prefix)) return 0;

  const source = user.avatarSeed.slice(prefix.length).match(/^(\d+):[0-7]$/);
  const batch = Number(source?.[1]);
  return batch < AVATAR_SET_COUNT ? batch : 0;
}

export function MobileAvatarPicker({ user, headingId, hintId }: { user: AuthUser; headingId: string; hintId: string }) {
  const name = useId();
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const { t, batch, setBatch, savedSeed, selectedSeed, batchSeeds, save, select, submit } = useAvatarPicker(user, savedAvatarBatch(user));
  const candidates = batchSeeds.slice(0, 7);
  const firstSeed = candidates.includes(savedSeed) ? batchSeeds[7] : savedSeed;
  const seeds = [firstSeed, ...candidates];
  const hasDraft = selectedSeed !== savedSeed;
  useMobileMenuAction(t("Save avatar"), hasDraft ? submit : undefined, save.isPending);

  const startSwipe = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    swipeStart.current = !save.isPending && event.touches.length === 1
      ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const finishSwipe = (event: TouchEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || save.isPending || event.changedTouches.length !== 1) return;

    const { clientX, clientY } = event.changedTouches[0];
    const horizontal = clientX - start.x;
    const vertical = clientY - start.y;
    if (Math.abs(horizontal) < SWIPE_DISTANCE || Math.abs(horizontal) <= Math.abs(vertical)) return;

    event.preventDefault();
    const direction = event.currentTarget.matches(":dir(rtl)") ? -1 : 1;
    const next = batch - Math.sign(horizontal) * direction;
    if (next >= 0 && next < AVATAR_SET_COUNT) setBatch(next);
  };

  return (
    <div className="mobile-avatar-picker">
      <fieldset disabled={save.isPending} aria-labelledby={headingId} aria-describedby={hintId}>
        <div className="mobile-avatar-picker__options" onTouchStart={startSwipe} onTouchEnd={finishSwipe}
          onTouchCancel={() => { swipeStart.current = null; }}>
          {seeds.map((seed, index) => (
            <label key={seed} className="mobile-avatar-picker__option">
              <input
                type="radio"
                name={name}
                value={seed}
                checked={selectedSeed === seed}
                aria-label={seed === savedSeed ? t("Current avatar") : t("Avatar {number}", { number: index + 1 })}
                onChange={() => select(seed)}
              />
              <UserAvatar user={seed === savedSeed ? user : { id: user.id, avatarSeed: seed }} className="mobile-avatar-picker__image" />
              <span className="mobile-avatar-picker__check" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mobile-avatar-picker__pagination" inert={save.isPending}>
        <Pagination
          page={batch + 1}
          pageSize={1}
          total={AVATAR_SET_COUNT}
          itemLabel="Avatar"
          arrowControls
          onPageChange={(page) => setBatch(page - 1)}
        />
      </div>

      {save.isError && (
        <p className="mobile-avatar-picker__error" role="alert">
          {save.error instanceof ApiError ? save.error.message : t("Could not save avatar. Please try again.")}
        </p>
      )}
    </div>
  );
}

export function MobileAvatarPickerPlaceholder({ label }: { label: string }) {
  return (
    <div className="mobile-avatar-picker__options" role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: 8 }, (_, index) => (
        <span key={index} className="mobile-avatar-picker__placeholder" aria-hidden="true">
          <span className="mobile-avatar-picker__image" />
        </span>
      ))}
    </div>
  );
}
