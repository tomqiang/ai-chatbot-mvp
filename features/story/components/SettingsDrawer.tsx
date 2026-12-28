'use client'

import { useState, useEffect } from 'react'
import LogsList from './LogsList'
import ClearAllDataModal from './ClearAllDataModal'

interface SettingsDrawerProps {
  isOpen: boolean
  onClose: () => void
  onDataCleared?: () => void
  title: string // 自己起的名字，没有就是空的
  onRename: (title: string) => Promise<string | null> // 返回出错的话
}

export default function SettingsDrawer({ isOpen, onClose, onDataCleared, title, onRename }: SettingsDrawerProps) {
  const [adminKey, setAdminKey] = useState('')
  const [name, setName] = useState(title)
  const [naming, setNaming] = useState('')
  useEffect(() => setName(title), [title])
  const [view, setView] = useState<'main' | 'logs'>('main')
  const [isLoggingEnabled, setIsLoggingEnabled] = useState(false)
  const [isClearModalOpen, setIsClearModalOpen] = useState(false)

  useEffect(() => {
    // Check if logging is enabled
    // Note: LOG_LLM is server-side only, so we show the button
    // and let the API handle the actual check
    setIsLoggingEnabled(true) // Always show, API will handle access control
  }, [])

  if (!isOpen) return null

  const handleLogsClick = () => {
    setView('logs')
  }

  const handleBack = () => {
    setView('main')
  }

  return (
    <>
      {/* Overlay */}
      <div className="settings-overlay" onClick={onClose} />
      
      {/* Drawer */}
      <div className="settings-drawer">
        <div className="settings-drawer-header">
          {view === 'logs' && (
            <button className="settings-back-btn" onClick={handleBack}>
              ← 返回
            </button>
          )}
          <h2 className="settings-drawer-title">{view === 'logs' ? 'AI 调用日志' : '设置'}</h2>
          <button className="settings-close-btn" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <div className="settings-drawer-content">
          {view === 'main' ? (
            <div className="settings-main">
              <form
                className="settings-section"
                onSubmit={async (e) => {
                  e.preventDefault()
                  setNaming('正在保存…')
                  setNaming((await onRename(name.trim())) || '已保存')
                }}
              >
                <h3 className="settings-section-title">这个故事</h3>
                <div className="settings-field">
                  <label htmlFor="story-name">名字</label>
                  <input
                    id="story-name"
                    value={name}
                    maxLength={30}
                    onChange={(e) => {
                      setName(e.target.value)
                      setNaming('')
                    }}
                    placeholder="不写就用世界的名字"
                    className="settings-input"
                  />
                  <p className="settings-hint" role="status">
                    {naming || '故事架和首页都用这个名字'}
                  </p>
                </div>
                <button className="settings-action-btn" disabled={name.trim() === title}>
                  保存名字
                </button>
              </form>
              <details className="settings-care">
                <summary>维护（平时用不到）</summary>
              <div className="settings-section">
                <h3 className="settings-section-title">管理员</h3>
                <div className="settings-field">
                  <label htmlFor="admin-key">管理员密钥</label>
                  <input
                    id="admin-key"
                    type="password"
                    value={adminKey}
                    onChange={(e) => setAdminKey(e.target.value)}
                    placeholder="只在这次打开时有效"
                    className="settings-input"
                  />
                  <p className="settings-hint">
                    线上看日志要填这个密钥
                  </p>
                </div>
              </div>

              <div className="settings-section">
                <h3 className="settings-section-title">日志</h3>
                {isLoggingEnabled ? (
                  <button
                    className="settings-action-btn"
                    onClick={handleLogsClick}
                  >
                    看 AI 调用日志
                  </button>
                ) : (
                  <p className="settings-disabled">
                    日志没有打开。把 LOG_LLM 设成 true 就会记录。
                  </p>
                )}
              </div>

              <div className="settings-section">
                <h3 className="settings-section-title">清空</h3>
                <button
                  className="settings-action-btn settings-danger-btn"
                  onClick={() => setIsClearModalOpen(true)}
                >
                  清空全部数据
                </button>
                <p className="settings-hint">
                  永久删除所有故事、日志和状态，找不回来
                </p>
              </div>
              </details>
            </div>
          ) : (
            <LogsList adminKey={adminKey} onClose={onClose} />
          )}
        </div>
      </div>

      <ClearAllDataModal
        isOpen={isClearModalOpen}
        onClose={() => setIsClearModalOpen(false)}
        onSuccess={() => {
          if (onDataCleared) {
            onDataCleared()
          }
        }}
      />
    </>
  )
}
