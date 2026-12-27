'use client'

import { useState } from 'react'
import { clearAllDataAction } from '@/app/actions/clearAllData'

interface ClearAllDataModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

export default function ClearAllDataModal({ isOpen, onClose, onSuccess }: ClearAllDataModalProps) {
  const [confirmText, setConfirmText] = useState('')
  const [adminSecret, setAdminSecret] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleConfirm = async () => {
    if (confirmText !== 'DELETE' || isLoading) return

    setIsLoading(true)
    setError(null)

    try {
      const result = await clearAllDataAction(confirmText, adminSecret)

      if (result.ok) {
        // Success - close modal and refresh
        setConfirmText('')
        setAdminSecret('')
        onSuccess()
        onClose()
      } else {
        setError(result.error || '没有清空成功，请稍后再试。')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '出了点问题，请稍后再试。')
    } finally {
      setIsLoading(false)
    }
  }

  const handleClose = () => {
    if (isLoading) return
    setConfirmText('')
    setAdminSecret('')
    setError(null)
    onClose()
  }

  const canConfirm = confirmText === 'DELETE' && !isLoading

  return (
    <>
      {/* Overlay */}
      <div className="modal-overlay" onClick={handleClose} />
      
      {/* Modal */}
      <div className="clear-all-modal">
        <div className="clear-all-modal-header">
          <h2 className="clear-all-modal-title">清空全部数据</h2>
          <button 
            className="clear-all-modal-close"
            aria-label="关闭"
            onClick={handleClose}
            disabled={isLoading}
          >
            ×
          </button>
        </div>

        <div className="clear-all-modal-content">
          <div className="clear-all-warning">
            <p className="clear-all-warning-text">
              这会<strong>永久删除</strong>下面这些：
            </p>
            <ul className="clear-all-warning-list">
              <li>所有故事和章节</li>
              <li>故事的状态和摘要</li>
              <li>所有 AI 调用日志</li>
              <li>锁和临时数据</li>
            </ul>
            <p className="clear-all-warning-text">
              <strong>删了找不回来。</strong>
            </p>
          </div>

          <div className="clear-all-confirm-section">
            <label htmlFor="confirm-input" className="clear-all-confirm-label">
              要继续，请输入 <strong>DELETE</strong>：
            </label>
            <input
              id="confirm-input"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              className="clear-all-confirm-input"
              disabled={isLoading}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canConfirm) {
                  handleConfirm()
                }
              }}
            />
            <label htmlFor="admin-secret-input" className="clear-all-confirm-label">
              管理员清空密钥（ADMIN_CLEAR_SECRET）：
            </label>
            <input
              id="admin-secret-input"
              type="password"
              value={adminSecret}
              onChange={(e) => setAdminSecret(e.target.value)}
              className="clear-all-confirm-input"
              disabled={isLoading}
              autoComplete="off"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canConfirm) {
                  handleConfirm()
                }
              }}
            />
          </div>

          {error && (
            <div className="clear-all-error">
              {error}
            </div>
          )}

          {isLoading && (
            <div className="clear-all-loading">
              正在清空…
            </div>
          )}
        </div>

        <div className="clear-all-modal-footer">
          <button
            className="clear-all-btn clear-all-btn-cancel"
            onClick={handleClose}
            disabled={isLoading}
          >
            取消
          </button>
          <button
            className="clear-all-btn clear-all-btn-confirm"
            onClick={handleConfirm}
            disabled={!canConfirm}
          >
            {isLoading ? '正在清空…' : '清空全部数据'}
          </button>
        </div>
      </div>
    </>
  )
}
