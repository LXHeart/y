<template>
  <div class="glass-card image-upload">
    <div class="section-label" style="padding: 16px 20px 0;">参考图片 <span class="count">{{ images.length }}/9</span></div>

    <div
      class="drop-zone"
      :class="{ dragging, 'has-images': images.length > 0 }"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
      @click="triggerInput"
    >
      <input
        ref="fileInput"
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/bmp,image/tiff,image/gif"
        style="display:none"
        @change="onFileChange"
      />

      <div v-if="images.length === 0" class="drop-placeholder">
        <div class="drop-icon">🖼</div>
        <div class="drop-text">拖拽或点击上传参考图片</div>
        <div class="drop-hint">支持 JPG / PNG / WebP · 最多 9 张 · 单张 &lt;30MB</div>
      </div>

      <div v-else class="thumbnails" @click.stop>
        <div
          v-for="(img, i) in images"
          :key="img.id"
          class="thumb-wrap"
        >
          <img :src="img.dataUrl" :alt="img.name" class="thumb" />
          <span class="thumb-label">@图片{{ i + 1 }}</span>
          <button class="thumb-remove" @click.stop="removeImage(img.id)">×</button>
        </div>
        <div v-if="images.length < 9" class="thumb-add" @click.stop="triggerInput">
          <span>+</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { ImageItem } from '../composables/useGenerate'

const props = defineProps<{ images: ImageItem[] }>()
const emit = defineEmits<{
  'update:images': [ImageItem[]]
}>()

const dragging = ref(false)
const fileInput = ref<HTMLInputElement>()

function triggerInput() {
  fileInput.value?.click()
}

async function processFiles(files: File[]) {
  const remaining = 9 - props.images.length
  const toProcess = files.slice(0, remaining)
  const results: ImageItem[] = []
  for (const file of toProcess) {
    if (file.size > 30 * 1024 * 1024) continue
    const dataUrl = await readAsDataUrl(file)
    results.push({
      id: crypto.randomUUID(),
      name: file.name,
      dataUrl,
      mimeType: file.type,
    })
  }
  emit('update:images', [...props.images, ...results])
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function onDrop(e: DragEvent) {
  dragging.value = false
  const files = Array.from(e.dataTransfer?.files ?? [])
  processFiles(files)
}

function onFileChange(e: Event) {
  const files = Array.from((e.target as HTMLInputElement).files ?? [])
  processFiles(files)
  ;(e.target as HTMLInputElement).value = ''
}

function removeImage(id: string) {
  emit('update:images', props.images.filter(img => img.id !== id))
}
</script>

<style scoped>
.image-upload {
  padding: 0 0 16px;
}

.count {
  color: var(--text-muted);
  font-size: 0.75rem;
  text-transform: none;
  letter-spacing: 0;
  font-weight: 400;
}

.drop-zone {
  margin: 12px 16px 0;
  border: 1.5px dashed var(--border);
  border-radius: 12px;
  min-height: 120px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
  padding: 16px;
}

.drop-zone:hover, .drop-zone.dragging {
  border-color: rgba(139, 92, 246, 0.5);
  background: rgba(139, 92, 246, 0.05);
}

.drop-zone.has-images {
  cursor: default;
  align-items: flex-start;
  justify-content: flex-start;
}

.drop-placeholder {
  text-align: center;
  pointer-events: none;
}

.drop-icon {
  font-size: 2rem;
  margin-bottom: 8px;
  opacity: 0.4;
}

.drop-text {
  color: var(--text-secondary);
  font-size: 0.9rem;
  margin-bottom: 4px;
}

.drop-hint {
  color: var(--text-muted);
  font-size: 0.78rem;
}

.thumbnails {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  width: 100%;
}

.thumb-wrap {
  position: relative;
  width: 80px;
  height: 80px;
  flex-shrink: 0;
}

.thumb {
  width: 80px;
  height: 80px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid var(--border);
}

.thumb-label {
  position: absolute;
  bottom: 4px;
  left: 4px;
  font-size: 0.65rem;
  background: rgba(0,0,0,0.7);
  color: var(--accent-cyan);
  padding: 1px 5px;
  border-radius: 4px;
  pointer-events: none;
}

.thumb-remove {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(239, 68, 68, 0.85);
  color: white;
  font-size: 0.85rem;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s;
}

.thumb-remove:hover {
  background: rgb(239, 68, 68);
}

.thumb-add {
  width: 80px;
  height: 80px;
  border: 1.5px dashed var(--border);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-size: 1.5rem;
  cursor: pointer;
  transition: border-color 0.2s, color 0.2s;
}

.thumb-add:hover {
  border-color: rgba(139, 92, 246, 0.5);
  color: var(--accent-purple);
}
</style>
