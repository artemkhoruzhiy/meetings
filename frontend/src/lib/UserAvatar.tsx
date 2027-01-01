import { Avatar } from '@heroui/react'
import { userName, type User } from '@/api/auth'
import { useAvatar } from '@/api/profile'

/** The first letters of the first two words, e.g. "AL" for "Ada Lovelace". */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase()
}

/**
 * The signed-in user's avatar, or their initials without one (and until it has loaded). The initials are hidden from
 * assistive technology, and so is the picture unless it gets an `alt`, because the name is normally next to it.
 */
export function UserAvatar({ user, alt = '', large = false }: { user: User; alt?: string; large?: boolean }) {
  const src = useAvatar(user.avatarId)
  return (
    <Avatar size="sm" color="accent" variant="soft" className={large ? 'size-24 rounded-full' : undefined}>
      {src && <Avatar.Image src={src} alt={alt} className="object-cover" />}
      <Avatar.Fallback aria-hidden="true" className={large ? 'text-3xl' : undefined}>
        {initials(userName(user))}
      </Avatar.Fallback>
    </Avatar>
  )
}
