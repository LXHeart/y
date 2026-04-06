<template>
  <div class="glass-card prompt-input">
    <div style="padding: 16px 20px 0;">
      <div class="section-label">内容描述</div>
      <textarea
        :value="description"
        @input="$emit('update:description', ($event.target as HTMLTextAreaElement).value)"
        placeholder="描述你想要生成的视频内容，例如：一只橘猫慵懒地躺在阳光下的窗台，微风吹动窗帘，午后的光线斑驳落在猫咪身上..."
        rows="4"
        style="resize: vertical; min-height: 100px;"
      />
    </div>

    <button class="options-toggle" @click="showOptions = !showOptions">
      <span>高级选项</span>
      <span class="chevron" :class="{ open: showOptions }">›</span>
    </button>

    <div v-if="showOptions" class="options-body fade-in">
      <div class="option-row">
        <div class="section-label">视频时长：{{ duration }}秒</div>
        <input
          :value="duration"
          @input="$emit('update:duration', Number(($event.target as HTMLInputElement).value))"
          type="range" min="4" max="15" step="1"
          class="slider"
        />
        <div class="slider-labels">
          <span>4s</span><span>15s</span>
        </div>
      </div>

      <div class="option-row">
        <div class="section-label">画面比例</div>
        <div class="radio-group">
          <label
            v-for="opt in ratioOptions"
            :key="opt.value"
            class="radio-item"
            :class="{ active: ratio === opt.value }"
          >
            <input
              type="radio"
              :value="opt.value"
              :checked="ratio === opt.value"
              @change="$emit('update:ratio', opt.value)"
              style="display:none"
            />
            {{ opt.label }}
          </label>
        </div>
      </div>

      <div class="option-row">
        <div class="section-label">用途场景</div>
        <div class="radio-group">
          <label
            v-for="opt in sceneOptions"
            :key="opt"
            class="radio-item"
            :class="{ active: scene === opt }"
          >
            <input
              type="radio"
              :value="opt"
              :checked="scene === opt"
              @change="$emit('update:scene', opt)"
              style="display:none"
            />
            {{ opt }}
          </label>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

defineProps<{
  description: string
  duration: number
  ratio: '16:9' | '9:16'
  scene: string
}>()

defineEmits<{
  'update:description': [string]
  'update:duration': [number]
  'update:ratio': [string]
  'update:scene': [string]
}>()

const showOptions = ref(false)

const ratioOptions = [
  { value: '16:9', label: '横屏 16:9' },
  { value: '9:16', label: '竖屏 9:16' },
]

const sceneOptions = ['不限', '广告营销', '短剧', '产品展示', '风景纪录', '创意艺术']
</script>

<style scoped>
.prompt-input {
  padding-bottom: 4px;
}

.options-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 20px;
  background: transparent;
  color: var(--text-muted);
  font-size: 0.82rem;
  cursor: pointer;
  transition: color 0.2s;
  border-top: 1px solid var(--border);
  margin-top: 12px;
}

.options-toggle:hover {
  color: var(--text-secondary);
}

.chevron {
  transition: transform 0.2s;
  font-size: 1rem;
}

.chevron.open {
  transform: rotate(90deg);
}

.options-body {
  padding: 0 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.option-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(
    to right,
    var(--accent-purple) 0%,
    var(--accent-purple) calc((var(--val, 50)) * 1%),
    rgba(255,255,255,0.1) calc((var(--val, 50)) * 1%)
  );
  outline: none;
  border: none;
  padding: 0;
  cursor: pointer;
}

.slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--accent-purple);
  box-shadow: 0 0 8px rgba(139,92,246,0.5);
  cursor: pointer;
}

.slider-labels {
  display: flex;
  justify-content: space-between;
  font-size: 0.72rem;
  color: var(--text-muted);
}

.radio-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.radio-item {
  padding: 5px 14px;
  border-radius: 20px;
  border: 1px solid var(--border);
  font-size: 0.82rem;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.15s;
  user-select: none;
}

.radio-item:hover {
  border-color: rgba(139,92,246,0.4);
  color: var(--text-primary);
}

.radio-item.active {
  background: rgba(139,92,246,0.15);
  border-color: rgba(139,92,246,0.6);
  color: var(--accent-purple);
}
</style>
