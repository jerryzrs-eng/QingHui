import test from 'node:test'
import assert from 'node:assert/strict'
import { cachedFit, fitLab, labEquation } from '../labFit.js'

function near(actual, expected, error = 1e-9) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual-expected) <= error, actual+' != '+expected)
}
function coefficients(fit, expected, error) {
  assert.equal(fit.coeffs.length, expected.length)
  expected.forEach((value,i) => near(fit.coeffs[i], value, error))
}
const sample = (xs,fn) => xs.map(x => [x,fn(x)])

test('Measured points keep their order, and repeats contribute to a line independently', () => {
  const points = Object.freeze([[2,5],[0,1],[0,3],[1,3]].map(p => Object.freeze(p)))
  const fit = fitLab(points,'line')
  coefficients(fit,[16/11,21/11])
  near(fit.at(3),69/11)
  near(fit.r2,8/11)
  assert.equal(labEquation(fitLab([[-2,1],[2,5]],'line'),'t','v'), 'v = t + 3')
  const constant = fitLab([[3,-2],[4,-2]],'line')
  assert.equal(constant.r2,null)
  assert.equal(labEquation(constant),'y = −2')
})

test('Through-origin models minimize vertical residuals without an intercept', () => {
  const origin = fitLab([[0,2],[1,3],[2,5]],'origin')
  coefficients(origin,[13/5])
  near(origin.at(0),0)
  near(origin.r2,0.1)
  assert.equal(labEquation(origin,'I','U'),'U = 2.6I')
  const inverse = fitLab([[-1,6],[2,-4]],'inverse')
  coefficients(inverse,[-6.4])
  near(inverse.at(-2),3.2)
  assert.ok(Number.isNaN(inverse.at(0)))
  assert.equal(labEquation(inverse,'V','p'),'p = −6.4/V')
  assert.equal(labEquation(fitLab([[1,0],[2,0]],'origin')),'y = 0')
})

test('Quadratic recovers negative curvature; degenerate linear data has no spurious square term', () => {
  const points = sample([0,.2,.5,.7,1,1.4], t => -4.9*t*t + 3*t + 1)
  const fit = fitLab(points,'quadratic')
  coefficients(fit, [-4.9,3,1])
  near(fit.r2,1)
  near(fit.at(1.5),-5.525)
  assert.equal(labEquation(fit,'t','h'),'h = −4.9t² + 3t + 1')
  const line = fitLab(sample([.1,.3,.4,.8,1.5], x => x*.7),'quadratic')
  assert.equal(labEquation(line),'y = 0.7x')
  assert.equal(labEquation(fitLab([[-2,-4],[0,0],[1,-1]],'quadratic')),'y = −x²')
})

test('Narrow time windows evaluate and display in a stable local frame', () => {
  const points = sample([0,1,2,3,4,5], x => 3*x*x - x + 7).map(([x,y]) => [99999+x*.01,y])
  const fit = fitLab(points,'quadratic')
  points.forEach(([x,y]) => near(fit.at(x),y,1e-7))
  assert.equal(labEquation(fit,'t','s'),'s = 30000(t − 99999)² − 100(t − 99999) + 7')
  assert.equal(labEquation(fitLab([[1e-6,0],[2e-6,2e-9]],'line')),'y = 0.002x − 2e−9')
})

test('Manual line follows the drawn endpoints, not the fitted trend, even with negative R²', () => {
  const points = [[1,1],[2,2],[3,3]]
  const line = fitLab(points,'manual',[[3,-3],[1,-1]])
  coefficients(line,[-1,0])
  near(line.at(-1),1)
  near(line.r2,-27)
  assert.equal(labEquation(line),'y = −x')
  assert.throws(() => fitLab(points,'manual',[[1,1],[1,2]]), /横坐标/)
})

test('Sine recovers non-grid frequency, both phase quadrants and DC offset', () => {
  for (const phase of [.8,-2.2]) {
    const xs = Array.from({length:52},(_,i) => -3 + i*.18)
    const f = t => 4*Math.sin(1.731*t+phase)-1
    const fit = fitLab(sample(xs,f),'sine')
    coefficients(fit,[4,1.731,phase,-1])
    near(fit.r2,1)
    near(fit.at(1.23),f(1.23))
    assert.equal(labEquation(fit,'t','s'), 's = 4sin(1.731t ' + (phase > 0 ? '+ 0.8' : '− 2.2') + ') − 1')
  }
  const simple = Array.from({length:23},(_,i) => [i*.14,Math.sin(i*.14)])
  assert.equal(labEquation(fitLab(simple,'sine')), 'y = sin(x)')
})

test('Sine search respects actual sample times in noisy, shuffled, uneven measurements', () => {
  const points = Array.from({length:47},(_,i) => {
    const t = i*.19 + Math.sin(i)*.04 - 2
    return [t, 2.4*Math.sin(t*2.13-.76) - 1.2 + Math.cos(3*i)*.07]
  })
  const fit = fitLab(points.reverse(),'sine')
  coefficients(fit,[2.4,2.13,-.76,-1.2],.01)
  assert.ok(fit.r2 > .998 && fit.r2 < 1)
})

test('Bad rows, repeated abscissas and indeterminate fits report the reason', () => {
  assert.throws(() => fitLab([[0,0]],'line'),/2/)
  assert.throws(() => fitLab([[0,0],[0,1]],'line'),/不同的横坐标/)
  assert.throws(() => fitLab([[0,0],[0,1],[1,2]],'quadratic'),/3/)
  assert.throws(() => fitLab([[0,0],[1,2],[2,5],[3,9]],'sine'),/5/)
  assert.throws(() => fitLab(sample([1,2,3,4,5],()=>7),'sine'),/纵坐标/)
  assert.throws(() => fitLab(sample([1,2,3,4,5], x => (-1)**x),'sine'),/采样点/)
  assert.throws(() => fitLab([[0,0],[0,1]],'origin'),/非零/)
  assert.throws(() => fitLab([[0,0],[2,1]],'inverse'),/横坐标/)
  assert.throws(() => fitLab([[1,1],[1,Infinity]],'line'),/有效/)
  assert.throws(() => fitLab([[1,1],['2',2]],'line'),/有效/)
  assert.throws(() => fitLab([[1,1],[1,100001]],'line'),/100000/)
  assert.throws(() => fitLab(Array(513).fill([1,1]),'line'),/512/)
  assert.throws(() => fitLab([[0,0],[1,1]],'xyz'), /类型/)
  assert.throws(() => fitLab([[0,1],[Number.MIN_VALUE,2]],'line'),/数值/)
})

test('Immutable lab objects reuse successful fits; no equation before a manual line is drawn', () => {
  const points = Array.from({length:512},(_,i) => [i, Math.sin(.51*i+.25)])
  const lab = Object.freeze({kind:'sine',points})
  assert.equal(cachedFit(lab),cachedFit(lab))
  coefficients(cachedFit(lab),[1,.51,.25,0])
  assert.notEqual(cachedFit({...lab}),cachedFit(lab))
  assert.equal(cachedFit({kind:'manual',points}),null)
  assert.equal(cachedFit({kind:'none',points}),null)
  assert.equal(labEquation(fitLab([],'none')),'')
})
