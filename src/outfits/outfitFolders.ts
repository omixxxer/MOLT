import { database } from '../db/database'
import type { Outfit, OutfitFolder } from '../types/domain'

export const FOLDER_NAME_LENGTH = 30

/** A folder name as kept: spaces tidied, at most FOLDER_NAME_LENGTH characters; empty when there is nothing left. */
export function folderName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, FOLDER_NAME_LENGTH)
}

/** A new folder, or the one that already has that name (case and accents aside), so the same name is not twice. */
export async function createFolder(name: string, now = new Date()): Promise<OutfitFolder> {
  const clean = folderName(name)
  if (!clean) throw new Error('Una carpeta necesita nombre.')
  const same = (await database.outfitFolders.toArray()).find((folder) => sameName(folder.name, clean))
  if (same) return same
  const folder: OutfitFolder = { id: crypto.randomUUID(), name: clean, createdAt: now.toISOString() }
  await database.outfitFolders.add(folder)
  return folder
}

export async function renameFolder(folder: OutfitFolder, name: string): Promise<void> {
  const clean = folderName(name)
  if (!clean || clean === folder.name) return
  await database.outfitFolders.update(folder.id, { name: clean })
}

/** Deletes a folder; its outfits stay, only out of it. */
export async function deleteFolder(folder: OutfitFolder): Promise<void> {
  await database.transaction('rw', database.outfitFolders, database.outfits, async () => {
    await database.outfitFolders.delete(folder.id)
    const inside = (await database.outfits.toArray()).filter((outfit) => outfit.folderIds?.includes(folder.id))
    for (const outfit of inside) await database.outfits.update(outfit.id, { folderIds: outfit.folderIds!.filter((id) => id !== folder.id) })
  })
}

/** Puts an outfit in or out of a folder. */
export async function setInFolder(outfit: Outfit, folderId: string, inside: boolean): Promise<void> {
  const current = (await database.outfits.get(outfit.id))?.folderIds ?? []
  const folderIds = inside ? [...new Set([...current, folderId])] : current.filter((id) => id !== folderId)
  await database.outfits.update(outfit.id, { folderIds })
}

/** Moves an outfit from one folder to another: out of the first, into the second, at once. */
export async function moveToFolder(outfit: Outfit, fromId: string, toId: string): Promise<void> {
  await database.transaction('rw', database.outfits, async () => {
    const current = (await database.outfits.get(outfit.id))?.folderIds ?? []
    await database.outfits.update(outfit.id, { folderIds: [...new Set([...current.filter((id) => id !== fromId), toId])] })
  })
}

function sameName(left: string, right: string) {
  return left.localeCompare(right, 'es', { sensitivity: 'base' }) === 0
}
