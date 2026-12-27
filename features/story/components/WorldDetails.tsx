"use client"

import { World } from "@/features/story/lib/worlds"
import { useEffect } from "react"

const RULE = { forbidden: '不再新增', limited: '偶尔新增', allowed: '随时可以' }

interface WorldDetailsProps {
  world: World
  open: boolean
  onClose: () => void
  onSelect: (worldId: string) => void
}

export function WorldDetails({ world, open, onClose, onSelect }: WorldDetailsProps) {
  useEffect(() => {
    if (!open) return
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose()
      }
    }
    document.addEventListener("keydown", handleEsc)
    return () => document.removeEventListener("keydown", handleEsc)
  }, [open, onClose])

  if (!open) {
    return null
  }

  const { settings, examples } = world
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="world-details" role="dialog" aria-modal="true" aria-label={world.displayName} onClick={(event) => event.stopPropagation()}>
        <div className="snapshot-header">
          <div>
            <h2>{world.displayName}</h2>
            <p>{world.description}</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <h3>类型和语调</h3>
        <p>{settings.genre}</p>
        <div className="world-tags">
          {settings.tone.map((tone) => (
            <span key={tone}>{tone}</span>
          ))}
        </div>

        <h3>核心驱动力</h3>
        <p>{settings.coreLoop}</p>

        <h3>行动风格</h3>
        <ul>
          {settings.actionStyle.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        <h3>边界规则</h3>
        <ul>
          {settings.boundaryRules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>

        <h3>新人物和新地点</h3>
        <p>
          人物：{RULE[settings.entityPolicy.newNamedCharacters]}；地点：{RULE[settings.entityPolicy.newNamedPlaces]}
        </p>

        <h3>长线结构</h3>
        <p>{settings.longArc}</p>

        <h3>几章连着推进的大事件</h3>
        <ul>
          {settings.setPiece.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>

        <h3>写一句，会得到什么</h3>
        <div className="world-example">{examples.todayUserEvent}</div>
        <ul>
          {examples.expectedEmphasis.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {examples.anchorShapeHint && (
          <div className="world-shapes">
            {Object.entries(examples.anchorShapeHint).map(([key, value]) => (
              <div key={key}>
                <strong>{key}</strong>
                {value}
              </div>
            ))}
          </div>
        )}

        <div className="world-details-foot">
          <button type="button" className="action-button" onClick={onClose}>
            关闭
          </button>
          <button
            type="button"
            className="generate-button"
            onClick={() => {
              onSelect(world.id)
              onClose()
            }}
          >
            选这个世界
          </button>
        </div>
      </div>
    </div>
  )
}
