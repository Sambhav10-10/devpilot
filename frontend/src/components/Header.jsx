import { Link } from "react-router-dom";

export default function Header({ username, onLogout }) {
  return (
    <header className="topbar">
      <Link className="brand" to="/">
        <span className="brand-mark">D</span>
        <span>DevPilot</span>
      </Link>
      <div className="topbar-user">
        <span className="username">{username}</span>
        <button className="button button-quiet" onClick={onLogout} type="button">
          Sign out
        </button>
      </div>
    </header>
  );
}
