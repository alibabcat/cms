/**
 * «404» whose zero hangs from a string and swings, the institute's pendulum
 * motif. CSS only (globals.css, `.error-code-pendulum`), so it stays a server
 * component; visitors who ask for reduced motion see it hang still.
 */
export default function Pendulum404() {
  return (
    <div className="error-code error-code-pendulum" role="img" aria-label="404">
      <span className="digit" aria-hidden="true">4</span>
      <span className="pendulum" aria-hidden="true">
        <span className="pendulum-arm">
          <span className="pendulum-string" />
          <span className="digit pendulum-bob">0</span>
        </span>
      </span>
      <span className="digit" aria-hidden="true">4</span>
    </div>
  )
}
