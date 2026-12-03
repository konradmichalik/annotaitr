export function RemoteImagesBar({ hosts, onAllow }) {
  if (hosts.length === 0) { return null }
  return (
    <div className="remote-images-bar" role="status">
      <span>Images from {hosts.join(', ')} are not loaded.</span>
      <button type="button" className="btn remote-images-load" onClick={onAllow}>Load remote images</button>
    </div>
  )
}
