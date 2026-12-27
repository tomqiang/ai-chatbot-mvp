export default function StoryEmptyState() {
  return (
    <div className="empty-state">
      <div className="empty-icon">📖</div>
      <h2 className="empty-title">故事从这里开始</h2>
      <p className="empty-description">
        还没有章节。在上面写一句发生了什么，就会有第 1 章。
      </p>
      <div className="empty-example">
        <p className="example-label">可以这样写：</p>
        <ul className="example-list">
          <li>一二在森林中发现了一处古老的遗迹</li>
          <li>布布在战斗中保护了一二，但受了轻伤</li>
          <li>他们遇到了一位神秘的旅行商人</li>
        </ul>
      </div>
    </div>
  )
}
