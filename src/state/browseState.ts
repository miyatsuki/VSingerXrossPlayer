import type { Category, Singer } from '../types';
import { matchesListeningTags } from '../domain/listeningTags';
import type { ListeningTag, ListeningTagKind } from '../domain/listeningTags';
import type { BrowseGroup, BrowseRoute } from './browseRoute';

export class BrowseState {
  group: BrowseGroup = 'songs';
  searchText = '';
  selectedTag = '';
  selectedArtist = '';
  unseenOnly = false;
  selectedListeningTagIds = new Set<string>();

  chooseGroup(group: BrowseGroup): void {
    this.group = group;
  }

  restore(route: BrowseRoute, allowedTags: ReadonlySet<string>,
    allowedArtists: ReadonlySet<string>, allowedListeningTags: ReadonlySet<string>): void {
    this.group = route.kind === 'singer' ? 'singers'
      : route.kind === 'song' || route.kind === 'video' ? 'songs' : route.group;
    this.searchText = route.query.trim().normalize('NFKC').toLocaleLowerCase();
    this.selectedTag = allowedTags.has(route.tag) ? route.tag : '';
    this.selectedArtist = allowedArtists.has(route.artist) ? route.artist : '';
    this.unseenOnly = route.unseen === true;
    this.selectedListeningTagIds = new Set((route.listeningTags || [])
      .filter(id => allowedListeningTags.has(id)));
  }

  openSinger(): void {
    this.group = 'singers';
    this.searchText = '';
    this.selectedTag = '';
    this.selectedArtist = '';
    this.unseenOnly = false;
    this.selectedListeningTagIds.clear();
  }

  toRoute(categoryId?: string, videoId?: string): BrowseRoute {
    return {
      kind: 'browse', group: this.group, query: this.searchText,
      tag: this.selectedTag, artist: this.selectedArtist, unseen: this.unseenOnly,
      listeningTags: Array.from(this.selectedListeningTagIds).sort(), categoryId, videoId,
    };
  }

  get filters(): BrowseFilters {
    return {
      mode: this.group, searchText: this.searchText,
      selectedTag: this.selectedTag, selectedArtist: this.selectedArtist,
      unseenOnly: this.unseenOnly, selectedListeningTagIds: this.selectedListeningTagIds,
    };
  }
}

export interface BrowseFilters {
  mode: 'songs' | 'artists' | 'singers';
  searchText: string;
  selectedTag: string;
  selectedArtist: string;
  unseenOnly: boolean;
  selectedListeningTagIds: ReadonlySet<string>;
}

export function filterBrowseCategories(
  source: readonly Category[], filters: BrowseFilters,
  singers: ReadonlyMap<string, Singer>, singersByName: ReadonlyMap<string, Singer>,
  listeningTags: ReadonlyMap<string, ListeningTag>, viewedIds: ReadonlySet<string>,
): { categories: Category[]; activeListeningTagGroups: number } {
  const matches = (value: string) => value.normalize('NFKC').toLocaleLowerCase().includes(filters.searchText);
  const selectedTagGroups = new Map<ListeningTagKind, Set<string>>();
  for (const id of filters.selectedListeningTagIds) {
    const kind = listeningTags.get(id)?.kind;
    if (!kind) continue;
    const group = selectedTagGroups.get(kind) || new Set<string>();
    group.add(id);
    selectedTagGroups.set(kind, group);
  }
  const categories = source.flatMap(category => {
    if (filters.mode === 'singers' && filters.selectedTag && !category.tags?.includes(filters.selectedTag)) return [];
    const items = category.items.filter(song => {
      if (!matchesListeningTags(song.annotation, selectedTagGroups, listeningTags)) return false;
      if (filters.unseenOnly && viewedIds.has(song.video_url)) return false;
      if (filters.selectedArtist && song.original_artist_name !== filters.selectedArtist) return false;
      if (filters.selectedTag && !song.artist_tags?.includes(filters.selectedTag)
        && !song.singers?.some(name => singersByName.get(name)?.tags?.includes(filters.selectedTag))) return false;
      if (!filters.searchText) return true;
      const singer = singers.get(song.singer_id);
      return [category.title, song.title, song.original_artist_name || '', singer?.name || '',
        ...(song.singers || []), ...(category.tags || [])].some(matches);
    });
    return items.length ? [{ ...category, items }] : [];
  });
  return { categories, activeListeningTagGroups: selectedTagGroups.size };
}
