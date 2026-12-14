/** Normal equations for local least-squares stencils. Each measurement
 * touches at most four successive unknowns. Store the lower triangle
 * only and use a bandwidth-three Cholesky factorization, O(n) time/space. */
export class Profile {
  private diag: Float64Array
  private off: Float64Array
  private two: Float64Array
  private tri: Float64Array
  private rhs: Float64Array
  constructor(private n: number) {
    this.diag = new Float64Array(n)
    this.off = new Float64Array(n)
    this.two = new Float64Array(n)
    this.tri = new Float64Array(n)
    this.rhs = new Float64Array(n)
  }
  pin(i: number, target: number, weight = 1) {
    this.diag[i] += weight
    this.rhs[i] += weight * target
  }
  row(i: number, a: number, b: number, c: number, target: number, weight: number) {
    const x = this.diag,
      y = this.off,
      z = this.two,
      d = this.rhs
    x[i - 1] += weight * a * a
    x[i] += weight * b * b
    x[i + 1] += weight * c * c
    y[i] += weight * a * b
    y[i + 1] += weight * b * c
    z[i + 1] += weight * a * c
    d[i - 1] += weight * a * target
    d[i] += weight * b * target
    d[i + 1] += weight * c * target
  }
  jerk(i: number, target: number, w: number) {
    // Third finite difference across frames i-1 through i+2.
    const x = this.diag,
      y = this.off,
      z = this.two,
      d = this.rhs
    x[i - 1] += w
    x[i] += 9 * w
    x[i + 1] += 9 * w
    x[i + 2] += w
    y[i] -= 3 * w
    y[i + 1] -= 9 * w
    y[i + 2] -= 3 * w
    z[i + 1] += 3 * w
    z[i + 2] += 3 * w
    this.tri[i + 2] -= w
    d[i - 1] -= w * target
    d[i] += 3 * w * target
    d[i + 1] -= 3 * w * target
    d[i + 2] += w * target
  }
  solve() {
    const d = this.diag,
      e = this.off,
      g = this.two,
      x = this.rhs,
      h = this.tri
    for (let i = 0; i < this.n; i++) {
      if (i > 2) {
        h[i] /= d[i - 3]
        g[i] -= h[i] * e[i - 2]
        e[i] -= h[i] * g[i - 1]
        x[i] -= h[i] * x[i - 3]
      }
      if (i > 1) {
        g[i] /= d[i - 2]
        e[i] -= g[i] * e[i - 1]
        x[i] -= g[i] * x[i - 2]
      }
      if (i > 0) {
        e[i] /= d[i - 1]
        x[i] -= e[i] * x[i - 1]
      }
      d[i] = Math.sqrt(d[i] - e[i] ** 2 - g[i] ** 2 - h[i] ** 2)
      x[i] /= d[i]
    }
    for (let i = this.n - 1; i >= 0; i--) {
      if (i + 3 < this.n) x[i] -= h[i + 3] * x[i + 3]
      if (i + 2 < this.n) x[i] -= g[i + 2] * x[i + 2]
      if (i + 1 < this.n) x[i] -= e[i + 1] * x[i + 1]
      x[i] /= d[i]
    }
    return x
  }
}
