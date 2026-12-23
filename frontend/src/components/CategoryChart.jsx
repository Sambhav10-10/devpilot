const categories = [
  "bug",
  "security",
  "performance",
  "maintainability",
  "style"
];

export default function CategoryChart({ categoryCounts = [] }) {
  const counts = new Map(categoryCounts.map((item) => [item.category, item.count]));
  const maximum = Math.max(1, ...categories.map((category) => counts.get(category) || 0));

  return (
    <section className="panel category-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">ISSUE BREAKDOWN</p>
          <h2>Findings by category</h2>
        </div>
      </div>
      <div className="category-list">
        {categories.map((category) => {
          const count = counts.get(category) || 0;
          return (
            <div className="category-row" key={category}>
              <span>{category}</span>
              <div className="category-track">
                <div
                  className={`category-fill category-${category}`}
                  style={{ width: `${(count / maximum) * 100}%` }}
                />
              </div>
              <strong>{count}</strong>
            </div>
          );
        })}
      </div>
    </section>
  );
}
