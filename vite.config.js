import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// ビルド結果とその確認（preview）はGitHub Pagesのサブパス、開発サーバーはルートで動かす
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/shuugouchiten/' : '/',
  plugins: [react()],
}))
