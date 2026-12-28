/**
 * The one line under every sign-in button, in every app. Terms and Privacy are
 * one document; nothing else about data is said on the screens themselves.
 */
const URL = "https://www.moveazy.co.in/terms";

export default function AgreeLine({ className, style }) {
  return (
    <p className={className} style={className ? style : { margin: "14px 0 0", fontSize: 12, lineHeight: 1.5, textAlign: "center", opacity: 0.75, ...style }}>
      By continuing you agree to MovEazy&rsquo;s{" "}
      <a href={URL} target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>Terms &amp; Privacy Policy</a>.
    </p>
  );
}
