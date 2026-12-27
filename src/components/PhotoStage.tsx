import { EYES, FACE_OUTLINE, MOUTH, type Point } from '../analysis/metrics'

type Props = { url: string; name: string; width: number; height: number; landmarks?: Point[]; guides: boolean; busy: boolean }

export function PhotoStage({ url, name, width, height, landmarks, guides, busy }: Props) {
  const at = (index: number) => ({ x: landmarks![index].x * width, y: landmarks![index].y * height })
  const loop = (indexes: number[]) => `M${indexes.map((index) => `${at(index).x.toFixed(1)} ${at(index).y.toFixed(1)}`).join('L')}Z`
  const line = (from: number, to: number) => `M${at(from).x} ${at(from).y}L${at(to).x} ${at(to).y}`

  return (
    <div className="stage" style={{ aspectRatio: `${width} / ${height}` }}>
      <img src={url} alt={name} />
      {landmarks && guides && (
        <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          {landmarks.map((point, index) => <circle key={index} cx={point.x * width} cy={point.y * height} r={width / 560} />)}
          <path d={[loop(FACE_OUTLINE), ...EYES.map(loop), loop(MOUTH)].join('')} />
          <path className="axis" d={line(33, 263) + line(10, 152)} />
        </svg>
      )}
      {busy && <p className="stage-status">Measuring the photo</p>}
    </div>
  )
}
