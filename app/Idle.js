// animated sound bars shown while nothing is playing
export default function Idle({ text }) {
  return (
    <div className="idle">
      <div className="bars" aria-hidden="true">
        {Array.from({ length: 24 }, (_, i) => (
          <i key={i} style={{ animationDelay: `${-((i * 7) % 12) / 10}s` }} />
        ))}
      </div>
      <strong>Party Queue</strong>
      <span>{text}</span>
    </div>
  );
}
