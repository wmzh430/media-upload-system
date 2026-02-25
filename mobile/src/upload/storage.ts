import AsyncStorage from '@react-native-async-storage/async-storage'
const KEY = 'media_upload_state_v1'

export type Persisted = Record<string, any>

export async function loadState(): Promise<Persisted> {
  const raw = await AsyncStorage.getItem(KEY)
  return raw ? JSON.parse(raw) : {}
}

export async function saveState(state: Persisted): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(state))
}
