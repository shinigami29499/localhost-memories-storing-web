import { Circle } from "lucide-react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { useAnimationStore } from "@/store/animationStore";
import { Check } from "@/components/animate-ui/icons/check";
import { Pause } from "@/components/animate-ui/icons/pause";
import { Play } from "@/components/animate-ui/icons/play";
import { X } from "@/components/animate-ui/icons/x";
import { UserRoundCog } from "@/components/animate-ui/icons/user-round-cog";
import { LoaderCircle } from "@/components/animate-ui/icons/loader-circle";
import { Trash2 } from "@/components/animate-ui/icons/trash-2";
import { UserRound } from "@/components/animate-ui/icons/user-round";
import { getUserAvatarColor, UserAvatar } from "@/components/common/UserAvatar";
import { EntrancePlaceholder, IconButton, EmptyState, ErrorState, Spinner } from "@/components/ui";
import { PageDataPlaceholder } from "@/components/ui/PageDataPlaceholder";
import { MobileConfirmationDialog as ConfirmationDialog } from "../gallery/MobileConfirmationDialog";
import { formatLastActive, useUsersPage } from "@/pages/users/useUsersPage";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { MobileFilterPill } from "../layout/MobileFilterPill";
import { useMobileSearch } from "../layout/MobileSearchContext";
import "./mobile-users.css";

const roleOptions = [
  { value: "", label: "All" },
  { value: "superadmin", label: "Super admin" },
  { value: "admin", label: "Admin" },
  { value: "user", label: "User" },
] as const;
const statusOptions = [
  { value: "", label: "All" },
  { value: "disabled", label: "Paused" },
  { value: "pending_approval", label: "Pending" },
] as const;

function UserResults({ animate, children }: { animate: boolean; children: ReactNode }) {
  const isPresent = useIsPresent();
  return <motion.div aria-hidden={!isPresent || undefined} inert={!isPresent}
    exit={{ opacity: 0 }} transition={{ duration: animate ? 0.16 : 0 }}>
    {children}
  </motion.div>;
}

export function MobileUsersPage() {
  const { language, t, me, isAdmin, action, setAction, search, setSearch, roles, setRoles, statuses, setStatuses, useList, sentinel, now, isOnline, users, activeQuery, approve, reject, remove, disable, activate, updateRole, pagedUsers } = useUsersPage(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const profileDialog = useRef<HTMLDialogElement>(null);
  const selectedUser = pagedUsers.find((user) => user.id === selectedId);
  useEffect(() => {
    const dialog = profileDialog.current;
    if (!dialog) return;
    if (selectedUser && !dialog.open) dialog.showModal();
    if (!selectedUser && !action && dialog.open) dialog.close();
  }, [selectedUser, action]);
  const { value: searchDraft } = useMobileSearch();
  const debouncedSearch = useDebouncedValue(searchDraft);
  const motionEnabled = useAnimationStore((state) => state.enabled);
  const reducedMotion = useReducedMotion();
  const animateResults = motionEnabled && !reducedMotion;
  const roleFilter = roles[0] ?? "";
  const statusFilter = statuses[0] ?? "";
  const hasFilters = Boolean(search.trim() || roleFilter || statusFilter);
  const filterKey = JSON.stringify([search.trim().toLowerCase(), roleFilter, statusFilter]);
  const initialFilterKey = useRef(filterKey);
  const filtersChanged = useRef(false);
  useEffect(() => {
    if (filterKey !== initialFilterKey.current) filtersChanged.current = true;
  }, [filterKey]);
  const showEntrancePlaceholders = !filtersChanged.current && filterKey === initialFilterKey.current;
  useLayoutEffect(() => {
    if (debouncedSearch === searchDraft) {
      const trimmedSearch = debouncedSearch.trim();
      setSearch(trimmedSearch.length < 3 ? "" : trimmedSearch);
    }
  }, [debouncedSearch, searchDraft, setSearch]);
  const busy = approve.isPending || reject.isPending || activate.isPending || disable.isPending || updateRole.isPending || remove.isPending || action !== null;
  return <>
    <main className="mobile-users" aria-label={t("Users")}>
      <div className="mobile-users__filters">
        <div className="mobile-filter-pills" role="group" aria-label={t("Role")}>
          {roleOptions.map(({ value, label }) => <MobileFilterPill key={value} selected={roleFilter === value}
            onSelect={() => setRoles(value ? [value] : [])}>{t(label)}</MobileFilterPill>)}
        </div>
        <div className="mobile-filter-pills" role="group" aria-label={t("Status")}>
          {statusOptions.map(({ value, label }) => <MobileFilterPill key={value} selected={statusFilter === value}
            onSelect={() => setStatuses(value ? [value] : [])}>{t(label)}</MobileFilterPill>)}
        </div>
      </div>
      <div className="mobile-users__content admin-users__content">
        {activeQuery.isLoading && <PageDataPlaceholder layout="users" label={t("Loading users...")} />}
        {activeQuery.isError && !pagedUsers.length && <ErrorState message={t("Could not load users.")} onRetry={() => void activeQuery.refetch()} />}
        {activeQuery.data && <>
          <AnimatePresence mode="wait">
          <UserResults key={filterKey} animate={animateResults}>
          <ul className="mobile-users__list">{pagedUsers.map((user, index) => {
            const online = isOnline(user);
            const joinedDate = new Date(user.createdAt);
            const joined = Number.isNaN(joinedDate.getTime()) ? "" : joinedDate.toLocaleDateString(language === "vi" ? "vi-VN" : "en-US", {
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            });
            const statusLabel = user.status === "disabled" ? t("Paused") : user.status === "pending_approval" ? t("Pending") : null;
            const joinedLabel = joined ? `${t("Joined")} ${joined}` : "";
            const roleLabel = t(user.role.toLowerCase() === "superadmin" ? "Super admin" : user.role);
            const entranceDelay = animateResults ? Math.min(index, 6) * 0.04 : 0;
            const elapsed = user.lastSeenAt ? Math.max(0, now - Date.parse(user.lastSeenAt)) : NaN;
            const recent = user.status === "active" && Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= 6 * 60 * 60 * 1000;
            const lastActive = recent ? formatLastActive(user.lastSeenAt, language, now) : "";
            return <li key={user.id} className="mobile-users__item" data-status={user.status}
              style={{ "--mobile-users-accent": getUserAvatarColor(user.id) } as CSSProperties}>
              <EntrancePlaceholder show={showEntrancePlaceholders && index > 0} enabled={animateResults} delay={entranceDelay} />
              <motion.div className="mobile-users__row-content"
                initial={animateResults ? { opacity: 0 } : false} animate={{ opacity: 1 }}
                transition={{ duration: animateResults ? 0.24 : 0, delay: entranceDelay }}>
              <button type="button" className="mobile-users__avatar-wrap" data-avatar-user={user.id} aria-label={user.username} onClick={() => setSelectedId(user.id)}>
                <UserAvatar user={user} className="mobile-users__avatar" />
                <AnimatePresence>{statusLabel && <motion.span key={user.status} className="mobile-users__avatar-mask" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: animateResults ? 0.2 : 0 }}>
                  {user.status === "disabled" ? <Pause size={20} /> : (
                    <Circle size={20}>
                      <path d="M12 12l4 2" />
                      <path className="mobile-users__clock-hand" d="M12 12V6" />
                    </Circle>
                  )}
                </motion.span>}</AnimatePresence>
                {recent && (online
                  ? <span className="mobile-users__presence mobile-users__presence--online" role="img" aria-label={t("Online")} />
                  : <span className="mobile-users__presence" aria-label={`${t("Last active")} ${lastActive}`}>{elapsed < 3600000 ? `${Math.max(1, Math.floor(elapsed / 60000))}m` : `${Math.floor(elapsed / 3600000)}h`}</span>)}
              </button>
              <div className="mobile-users__details">
                <div className="mobile-users__identity">
                  <div>
                    <button type="button" className="mobile-users__name" aria-label={user.username} onClick={() => setSelectedId(user.id)}>
                      {user.username}
                    </button>
                  </div>
                  <span>
                    {joinedLabel ? `${joinedLabel} · ${roleLabel}` : roleLabel}
                    <span className="mobile-users__status">{statusLabel ? ` ·\u00a0${statusLabel}` : ""}</span>
                  </span>
                </div>
              </div>
              </motion.div>
            </li>;
          })}</ul>
          {pagedUsers.length === 0 && <EmptyState title={hasFilters ? "No matching users" : "No users yet"} hint={hasFilters ? "Try a different search or filter." : "User accounts will appear here."} />}
          </UserResults>
          </AnimatePresence>
        </>}
        {!useList && users.isFetchNextPageError && <ErrorState message={t("Could not load more users.")} onRetry={() => void users.fetchNextPage()} />}
        {!useList && users.hasNextPage && <div ref={sentinel}>{users.isFetchingNextPage && <Spinner />}</div>}
      </div>
    </main>
    <dialog ref={profileDialog} className="mobile-user-profile" aria-label={selectedUser?.username} onClose={() => setSelectedId(null)}>
      {selectedUser && <><div className="mobile-user-profile__hero">
        <UserAvatar user={selectedUser} className="mobile-user-profile__image" />
        <div className="mobile-user-profile__shade" />
        <button type="button" className="mobile-user-profile__close" aria-label={t("Close")} onClick={() => profileDialog.current?.close()}><X size={20} aria-hidden="true" /></button>
        <div className="mobile-user-profile__identity"><h2>{selectedUser.username}</h2><p>{t(selectedUser.role.toLowerCase() === "superadmin" ? "Super admin" : selectedUser.role)}</p>
              {isAdmin && selectedUser.id !== me?.id && (me?.role?.toLowerCase() === "superadmin" ? selectedUser.role.toLowerCase() !== "superadmin" : selectedUser.role.toLowerCase() === "user") && <div className="mobile-user-profile__actions">
                {selectedUser.status === "disabled" && <IconButton size="button" shape="circle" type="button" disabled={busy} aria-label={t("Resume {username}", { username: selectedUser.username })} onClick={() => setAction({ type: "activate", user: selectedUser })}>{activate.isPending && activate.variables === selectedUser.id ? <LoaderCircle size={18} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}</IconButton>}
                {selectedUser.status === "pending_approval" && <IconButton size="button" shape="circle" type="button" disabled={busy} aria-label={t("Approve {username}", { username: selectedUser.username })} onClick={() => setAction({ type: "approve", user: selectedUser })}>{approve.isPending && approve.variables === selectedUser.id ? <LoaderCircle size={18} aria-hidden="true" /> : <Check size={20} aria-hidden="true" />}</IconButton>}
                {selectedUser.id !== me?.id && selectedUser.status === "active" && <IconButton size="button" shape="circle" type="button" disabled={busy} aria-label={t("Pause {username}", { username: selectedUser.username })} onClick={() => setAction({ type: "disable", user: selectedUser })}>{disable.isPending && disable.variables === selectedUser.id ? <LoaderCircle size={18} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}</IconButton>}
                {me?.role?.toLowerCase() === "superadmin" && <IconButton size="button" shape="circle" type="button" disabled={busy} aria-label={t("Change role for {username}", { username: selectedUser.username })} onClick={() => setAction({ type: "role", user: selectedUser })}>{updateRole.isPending && updateRole.variables?.id === selectedUser.id ? <LoaderCircle size={18} aria-hidden="true" /> : selectedUser.role.toLowerCase() === "admin" ? <UserRoundCog size={18} aria-hidden="true" /> : <UserRound size={18} aria-hidden="true" />}</IconButton>}
                {selectedUser.id !== me?.id && <IconButton size="button" shape="circle" className="mobile-user-profile__delete" type="button" disabled={busy} aria-label={t(selectedUser.status === "pending_approval" ? "Reject {username}" : "Delete {username}", { username: selectedUser.username })} onClick={() => setAction({ type: selectedUser.status === "pending_approval" ? "reject" : "delete", user: selectedUser })}>{(reject.isPending && reject.variables === selectedUser.id) || (remove.isPending && remove.variables === selectedUser.id) ? <LoaderCircle size={18} aria-hidden="true" /> : selectedUser.status === "pending_approval" ? <X size={20} aria-hidden="true" /> : <Trash2 size={20} aria-hidden="true" />}</IconButton>}
              </div>}
        </div></div><div className="mobile-user-profile__body" /></>}
    </dialog>
    {action && isAdmin && <ConfirmationDialog
      portalContainer={profileDialog.current?.open ? profileDialog.current : undefined}
      confirmLabel={t(action.type === "approve" ? "Approve {username}" : action.type === "reject" ? "Reject {username}" : action.type === "role" ? "Change role for {username}" : action.type === "activate" ? "Resume {username}" : action.type === "disable" ? "Pause {username}" : "Delete {username}", { username: action.user.username })}
      title={t(action.type === "approve" ? "Approve {username}?" : action.type === "reject" ? "Reject {username}?" : action.type === "role" ? "Change role for {username}?" : action.type === "activate" ? "Resume {username}?" : action.type === "disable" ? "Pause {username}?" : "Delete {username}?", { username: action.user.username })}
      danger={action.type === "disable" || action.type === "reject" || action.type === "delete"} onClose={() => setAction(null)}
      onConfirm={async () => { if (action.type === "approve") await approve.mutateAsync(action.user.id); else if (action.type === "reject") await reject.mutateAsync(action.user.id); else if (action.type === "role") await updateRole.mutateAsync(action.user); else if (action.type === "activate") await activate.mutateAsync(action.user.id); else if (action.type === "disable") await disable.mutateAsync(action.user.id); else await remove.mutateAsync(action.user.id); }}>
      <p>{action.type === "approve" ? t("Approve {username} and allow them to create and update content?", { username: action.user.username }) : action.type === "reject" ? t("Reject {username}? They can request approval again.", { username: action.user.username }) : action.type === "role" ? t("Change {username} to {role}? They will need to sign in again to receive the new role.", { username: action.user.username, role: t(action.user.role.toLowerCase() === "admin" ? "user" : "admin") }) : action.type === "activate" ? t("Resume {username} so they can make changes again?", { username: action.user.username }) : action.type === "disable" ? t("Pause {username}? They can view content but cannot make changes.", { username: action.user.username }) : t("Delete {username}? Their account will be disabled and their sessions revoked.", { username: action.user.username })}</p>
    </ConfirmationDialog>}
  </>;
}

