import { View } from 'react-native'
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg'
import { useTheme } from '@/providers/ThemeProvider'
import { APPLICATIONS_PER_WEEKDAY } from '../targets'

type DayDatum = { day: string; submitted: number }

type WeeklyActivityChartProps = {
  data: DayDatum[]
  /** Target line value (per weekday). Prefer the server-provided value. */
  target?: number
}

const WIDTH = 320
const HEIGHT = 160
const PAD_LEFT = 32
const PAD_RIGHT = 8
const PAD_TOP = 16
const PAD_BOTTOM = 36

/**
 * Compact bar chart. Uses a fixed internal coordinate space scaled to the
 * container width, so labels stay readable on any screen. The chart is exposed
 * to assistive technology as one image with the numbers spelled out.
 */
export function WeeklyActivityChart({ data, target = APPLICATIONS_PER_WEEKDAY }: WeeklyActivityChartProps) {
  const { colors } = useTheme()
  const innerW = WIDTH - PAD_LEFT - PAD_RIGHT
  const innerH = HEIGHT - PAD_TOP - PAD_BOTTOM
  const maxValue = Math.max(target, ...data.map((d) => d.submitted))
  const scale = (v: number) => (maxValue > 0 ? (v / maxValue) * innerH : 0)
  const band = innerW / Math.max(1, data.length)
  const barWidth = Math.min(band * 0.5, 32)
  const targetY = PAD_TOP + innerH - scale(target)

  const summary =
    `Weekly application activity. ${data.map((d) => `${d.day} ${d.submitted}`).join(', ')}. ` +
    `Target ${target} per weekday.`

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} testID="weekly-activity-chart">
      <Svg width="100%" height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid meet">
        <SvgText x={0} y={PAD_TOP + 4} fontSize={10} fill={colors.mutedForeground}>
          {maxValue}
        </SvgText>
        <SvgText x={0} y={PAD_TOP + innerH + 4} fontSize={10} fill={colors.mutedForeground}>
          0
        </SvgText>

        <Line
          x1={PAD_LEFT}
          x2={WIDTH - PAD_RIGHT}
          y1={targetY}
          y2={targetY}
          stroke={colors.primaryBorder}
          strokeWidth={1}
          strokeDasharray="4 4"
        />

        {data.map((d, i) => {
          const h = scale(d.submitted)
          const x = PAD_LEFT + i * band + (band - barWidth) / 2
          const y = PAD_TOP + innerH - h
          return (
            <G key={d.day}>
              <Rect x={x} y={y} width={barWidth} height={h} rx={6} fill={colors.primary} />
              <SvgText x={x + barWidth / 2} y={y - 4} fontSize={11} fontWeight="600" textAnchor="middle" fill={colors.foreground}>
                {d.submitted}
              </SvgText>
              <SvgText
                x={PAD_LEFT + i * band + band / 2}
                y={HEIGHT - 10}
                fontSize={11}
                textAnchor="middle"
                fill={colors.mutedForeground}
              >
                {d.day}
              </SvgText>
            </G>
          )
        })}
      </Svg>
    </View>
  )
}
