import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import type { IShoppingListsModalProps } from './shopping-lists-modal.types';

// A signed-in user's lists (apps/web's shopping-list-switcher): open one,
// rename or delete the open one, start a new one (empty or from My products)
export const ShoppingListsModal = ({ isOpen, onClose }: IShoppingListsModalProps) => {
  const { lists, currentListId, switchList, createList, renameList, deleteList } = useShoppingList();
  const t = useTranslations();

  const current = lists.find((list) => list.id === currentListId);

  const [name, setName] = useState('');
  const [newName, setNewName] = useState('');
  const [fromFavourites, setFromFavourites] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [hasError, setHasError] = useState(false);

  const handleSwitch = (id: string) => {
    switchList(id);
    onClose();
  };

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setIsCreating(true);
    setHasError(false);
    try {
      await createList(trimmed, fromFavourites);
      setNewName('');
      onClose();
    } catch {
      setHasError(true);
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async () => {
    setHasError(false);
    try {
      await deleteList();
    } catch {
      setHasError(true);
    }
  };

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      // the rename box starts with the open list's name
      onShow={() => setName(current?.name ?? '')}
    >
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between px-5 py-3">
          <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
            {t('List.lists')}
          </Text>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text className="text-base text-teal">{t('Common.close')}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerClassName="gap-8 px-5 pb-8" keyboardShouldPersistTaps="handled">
          {hasError ? <FormBanner tone="error">{t('Auth.genericError')}</FormBanner> : null}

          <View className="rounded-card border border-line">
            {lists.map((list, index) => {
              const isCurrent = list.id === currentListId;
              return (
                <Pressable
                  key={list.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isCurrent }}
                  onPress={() => handleSwitch(list.id)}
                  className={`flex-row items-center justify-between px-4 py-4 active:bg-surface ${index > 0 ? 'border-t border-line' : ''}`}
                >
                  <Text className={`flex-1 text-base ${isCurrent ? 'font-semibold text-teal' : 'text-foreground'}`}>
                    {isCurrent ? '✓ ' : ''}
                    {list.name}
                  </Text>
                  <Text className="text-sm text-slate">{t('List.listCount', { count: list.count })}</Text>
                </Pressable>
              );
            })}
          </View>

          {current ? (
            <View className="gap-3">
              <FormField label={t('List.renameLabel')} value={name} onChange={setName} returnKeyType="done" />
              <View className="flex-row items-center justify-between">
                <ConfirmButton
                  label={t('List.deleteList')}
                  confirmLabel={t('List.deleteConfirm')}
                  onConfirm={() => void handleDelete()}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={!name.trim() || name.trim() === current.name}
                  onPress={() => renameList(name)}
                  hitSlop={8}
                >
                  <Text
                    className={`text-sm font-medium ${!name.trim() || name.trim() === current.name ? 'text-slate' : 'text-teal'}`}
                  >
                    {t('List.rename')}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <View className="gap-3">
            <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
              {t('List.newList')}
            </Text>
            <FormField label={t('List.newListLabel')} value={newName} onChange={setNewName} returnKeyType="done" />
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: fromFavourites }}
              onPress={() => setFromFavourites((value) => !value)}
              className="flex-row items-center gap-3 py-1"
            >
              <View
                className={`h-6 w-6 items-center justify-center rounded-control border ${fromFavourites ? 'border-teal bg-teal-soft' : 'border-ink-2'}`}
              >
                {fromFavourites ? <Text className="text-sm text-teal">✓</Text> : null}
              </View>
              <Text className="text-base text-foreground">{t('List.fromFavourites')}</Text>
            </Pressable>
            <ActionButton
              label={t('List.create')}
              loading={isCreating}
              loadingLabel={t('List.creating')}
              disabled={!newName.trim()}
              onPress={() => void handleCreate()}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};
