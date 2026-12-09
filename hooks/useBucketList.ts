/**
 * Hook de bucket list
 * Metas del grupo con filtros y suscripción realtime a Supabase.
 */

import { useState, useCallback, useMemo } from "react";
import { useFocusEffect } from "expo-router/react-navigation";
import { isCached, useCachedState } from "../lib/queryCache";
import { realtimeChannel } from "../lib/realtime";
import { bucketListService } from "../services/bucketList.service";
import {
  BucketListItem,
  BucketListCategory,
  CreateBucketListItemInput,
} from "../types/database";

// Los planes guardados se pintan al momento y se refrescan por detrás: el
// esqueleto solo sale la primera vez, sin nada que mostrar
export function useBucketList(groupId: string) {
  const cacheKey = `bucket-list:${groupId}`;
  const [items, setItems] = useCachedState<BucketListItem[]>(cacheKey, []);
  const [isLoading, setIsLoading] = useState(() => !isCached(cacheKey));
  const [activeCategory, setActiveCategory] =
    useState<BucketListCategory | null>(null);

  const fetchItems = useCallback(async () => {
    if (!groupId) return;
    try {
      const data = await bucketListService.getItems(groupId);
      setItems(data);
    } catch {
    } finally {
      setIsLoading(false);
    }
  }, [groupId, setItems]);

  useFocusEffect(
    useCallback(() => {
      fetchItems();

      const subscription = realtimeChannel(`bucket-list-realtime:${groupId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "bucket_list_items",
            filter: `group_id=eq.${groupId}`,
          },
          () => {
            fetchItems();
          },
        )
        .subscribe();

      return () => {
        subscription.unsubscribe();
      };
    }, [fetchItems, groupId]),
  );

  const filteredItems = useMemo(() => {
    if (!activeCategory) return items;
    return items.filter((item) => item.category === activeCategory);
  }, [items, activeCategory]);

  const pendingItems = useMemo(
    () => filteredItems.filter((item) => !item.is_completed),
    [filteredItems],
  );

  const completedItems = useMemo(
    () => filteredItems.filter((item) => item.is_completed),
    [filteredItems],
  );

  const pendingCount = useMemo(
    () => items.filter((item) => !item.is_completed).length,
    [items],
  );

  const completedCount = useMemo(
    () => items.filter((item) => item.is_completed).length,
    [items],
  );

  const addItem = useCallback(
    async (input: CreateBucketListItemInput): Promise<BucketListItem> => {
      const newItem = await bucketListService.createItem(input);
      setItems((prev) => [newItem, ...prev]);
      return newItem;
    },
    [setItems],
  );

  const toggleItem = useCallback(
    async (itemId: string, currentlyCompleted: boolean): Promise<void> => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId
            ? {
                ...item,
                is_completed: !currentlyCompleted,
                completed_at: !currentlyCompleted
                  ? new Date().toISOString()
                  : null,
              }
            : item,
        ),
      );

      try {
        await bucketListService.toggleComplete(itemId, !currentlyCompleted);
      } catch (e) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  is_completed: currentlyCompleted,
                  completed_at: currentlyCompleted ? item.completed_at : null,
                }
              : item,
          ),
        );
        throw e;
      }
    },
    [setItems],
  );

  const deleteItem = useCallback(
    async (itemId: string): Promise<void> => {
      const deletedItem = items.find((i) => i.id === itemId);
      setItems((prev) => prev.filter((item) => item.id !== itemId));

      try {
        await bucketListService.deleteItem(itemId);
      } catch (e) {
        if (deletedItem) {
          setItems((prev) => [...prev, deletedItem]);
        }
        throw e;
      }
    },
    [items, setItems],
  );

  return {
    allItems: items,
    items: filteredItems,
    pendingItems,
    completedItems,
    isLoading,
    pendingCount,
    completedCount,
    activeCategory,
    setActiveCategory,
    fetchItems,
    addItem,
    toggleItem,
    deleteItem,
  };
}
