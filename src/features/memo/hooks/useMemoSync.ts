import { useEffect } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { usesCloudStorage } from '@/shared/lib/firebase';
import { storage } from '@/shared/storage';
import type { Memo, MemoSummary, SortBy } from '@/shared/types';
import { isDraft } from '../utils/draftMemos';
import { activeMemos, searchMemos } from '../utils/searchMemos';
import { sortMemos } from '../utils/sortMemos';
import { upsertMemoCaches } from './memoCache';

function applyListCaches(queryClient: ReturnType<typeof useQueryClient>, memos: MemoSummary[]) {
  const lists = queryClient.getQueriesData<MemoSummary[]>({ queryKey: ['memos'] });
  for (const [key] of lists) {
    const filters = key[1] as { sortBy?: SortBy; q?: string } | undefined;
    const sortBy = filters?.sortBy === 'createdAt' ? 'createdAt' : 'updatedAt';
    const query = filters?.q ?? '';
    queryClient.setQueryData(key as QueryKey, searchMemos(sortMemos(activeMemos(memos), sortBy), query));
  }
  queryClient.setQueryData(
    ['trash'],
    memos
      .filter((memo) => memo.deletedAt != null)
      .sort((a, b) => (a.deletedAt! < b.deletedAt! ? 1 : a.deletedAt! > b.deletedAt! ? -1 : 0)),
  );
}

export function useMemoListSync() {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!usesCloudStorage()) return undefined;
    return storage.subscribeMemos((memos) => {
      applyListCaches(queryClient, memos);
    });
  }, [queryClient]);
}

export function useMemoLive(id: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!usesCloudStorage() || !id || isDraft(id)) return undefined;
    return storage.subscribeMemo(id, (memo) => {
      if (!memo) {
        queryClient.setQueryData(['memo', id], null);
        return;
      }
      const cached = queryClient.getQueryData<Memo | null>(['memo', id]);
      if (cached && cached.updatedAt >= memo.updatedAt) return;
      upsertMemoCaches(queryClient, memo);
    });
  }, [id, queryClient]);
}
