import { screen } from '@testing-library/react-native'
import { TargetProgressCard, clampForBar } from './TargetProgressCard'
import { renderScreen } from '../../../../tests/helpers/render'

const props = { title: 'Today’s Progress', submitted: 0, target: 50, remaining: 50, percent: 0 }

function bar() {
  return screen.getByRole('progressbar')
}

describe('TargetProgressCard', () => {
  it('shows the raw server percentage in the label, uncapped', async () => {
    await renderScreen(<TargetProgressCard {...props} submitted={60} remaining={0} percent={120} />)
    expect(screen.getByText('120%')).toBeTruthy()
  })

  it('clamps the bar to 100% when the percentage exceeds 100', async () => {
    await renderScreen(<TargetProgressCard {...props} percent={115} />)
    expect(bar().props.accessibilityValue).toMatchObject({ now: 100, text: '115%' })
  })

  it('reports an empty bar for zero progress', async () => {
    await renderScreen(<TargetProgressCard {...props} />)
    expect(bar().props.accessibilityValue).toMatchObject({ now: 0, text: '0%' })
  })

  it('rounds the label', async () => {
    await renderScreen(<TargetProgressCard {...props} percent={33.6} />)
    expect(screen.getByText('34%')).toBeTruthy()
  })

  it('formats large numbers', async () => {
    await renderScreen(<TargetProgressCard {...props} submitted={1234} target={5000} remaining={3766} percent={25} />)
    expect(screen.getByText('1,234')).toBeTruthy()
    expect(screen.getByText('3,766 remaining')).toBeTruthy()
  })
})

describe('clampForBar', () => {
  it.each([
    [-5, 0],
    [0, 0],
    [42, 42],
    [100, 100],
    [250, 100],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0]
  ])('clampForBar(%p) = %p', (input, expected) => {
    expect(clampForBar(input)).toBe(expected)
  })
})
