export function PythonLabWelcome(props: { onSignIn: () => void; busy: boolean; error: string }) {
  return <main className="academy-catalog" aria-labelledby="python-workspace-title">
    <p className="academy-eyebrow">CogverseAI Academy</p><h1 id="python-workspace-title">Python workspace</h1>
    <p>Sign in to write Python, run it in the browser and inspect its execution trace.</p>
    {props.error && <p role="alert">{props.error}</p>}
    <button className="academy-button" type="button" disabled={props.busy} onClick={props.onSignIn}>{props.busy ? 'Please wait…' : 'Sign in'}</button>
  </main>;
}
