import React, { useMemo, useState } from 'react'
import { View, Text, Button, FlatList, Image } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import * as Camera from 'expo-camera'
import { UploadManager, UploadItem, UploadState } from './upload/UploadManager'

export default function App() {
  const [items, setItems] = useState<UploadItem[]>([])
  const manager = useMemo(() => new UploadManager({
    apiBase: 'http://127.0.0.1:8000/api',
    maxParallel: 3,
    onUpdate: (next) => setItems([...next]),
  }), [])

  async function pick() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) return alert('Gallery permission denied')

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 1
    })
    if (res.canceled) return
    manager.addAssets(res.assets.slice(0, 10))
  }

  async function camera() {
    const camPerm = await Camera.requestCameraPermissionsAsync()
    if (!camPerm.granted) return alert('Camera permission denied')

    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1
    })
    if (res.canceled) return
    manager.addAssets(res.assets)
  }

  return (
    <View style={{ padding: 16, marginTop: 40 }}>
      <Text style={{ fontSize: 20, fontWeight: '700' }}>Media Upload (Mobile)</Text>
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
        <Button title="Pick" onPress={pick} />
        <Button title="Camera" onPress={camera} />
      </View>

      <FlatList
        style={{ marginTop: 16 }}
        data={items}
        keyExtractor={(it) => it.localId}
        renderItem={({ item }) => (
          <View style={{ borderWidth: 1, borderColor: '#ddd', padding: 12, borderRadius: 12, marginBottom: 10 }}>
            <Text style={{ fontWeight: '700' }}>{item.name}</Text>
            {item.previewUri ? <Image source={{ uri: item.previewUri }} style={{ width: 64, height: 64, borderRadius: 10, marginTop: 8 }} /> : null}
            <Text style={{ color: '#666', marginTop: 6 }}>{Math.round(item.size/1024)} KB • {item.mimeType}</Text>
            <Text style={{ marginTop: 6 }}>{Math.round(item.progress*100)}% • {item.state}{item.error ? ` • ${item.error}` : ''}</Text>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              {item.state === UploadState.IDLE && <Button title="Start" onPress={() => manager.start(item.localId)} />}
              {item.state === UploadState.UPLOADING && <Button title="Pause" onPress={() => manager.pause(item.localId)} />}
              {item.state === UploadState.PAUSED && <Button title="Resume" onPress={() => manager.resume(item.localId)} />}
              {(item.state === UploadState.UPLOADING || item.state === UploadState.PAUSED) && (
                <Button title="Cancel" onPress={() => manager.cancel(item.localId)} />
              )}
            </View>
          </View>
        )}
      />
    </View>
  )
}
