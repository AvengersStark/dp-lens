"""The pre-registered analysis of the DP Lens evaluation, using only the Python standard library.

Input: the CSV files the Teacher view exports.

    python3 analysis/analyze.py results.csv
    python3 analysis/analyze.py results.csv --rater2 rater-A.csv rater-B.csv
    python3 analysis/analyze.py --simulate 36 > synthetic.csv   # a synthetic file to try the pipeline

Primary analysis: ANCOVA of the posttest total with condition (full vs view-only) as the factor
and the pretest total as the covariate (plus class as a block when a `class` column is present),
reported as the adjusted difference, its 95% confidence interval and Hedges' g.
Inter-rater reliability: Cohen's kappa on the open items both raters scored.
"""

from __future__ import annotations

import argparse
import csv
import math
import random
import sys
from collections import defaultdict


# ---------------------------------------------------------------- small numerics

def _betacf(a: float, b: float, x: float) -> float:
    """Continued fraction for the incomplete beta function (Numerical Recipes, 6.4)."""
    qab, qap, qam = a + b, a + 1.0, a - 1.0
    c, d = 1.0, 1.0 - qab * x / qap
    d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
    h = d
    for m in range(1, 300):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
        c = 1.0 + aa / c if abs(1.0 + aa / c) > 1e-300 else 1e-300
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
        c = 1.0 + aa / c if abs(1.0 + aa / c) > 1e-300 else 1e-300
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < 1e-12:
            break
    return h


def betainc(a: float, b: float, x: float) -> float:
    """Regularized incomplete beta I_x(a, b)."""
    if x <= 0:
        return 0.0
    if x >= 1:
        return 1.0
    lbeta = math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1 - x)
    if x < (a + 1) / (a + b + 2):
        return math.exp(lbeta) * _betacf(a, b, x) / a
    return 1.0 - math.exp(lbeta) * _betacf(b, a, 1 - x) / b


def t_two_sided_p(t: float, df: float) -> float:
    return betainc(df / 2, 0.5, df / (df + t * t))


def t_quantile(p: float, df: float) -> float:
    """The t value with P(T <= t) = p, by bisection."""
    lo, hi = -100.0, 100.0
    for _ in range(200):
        mid = (lo + hi) / 2
        cdf = 1 - t_two_sided_p(mid, df) / 2 if mid >= 0 else t_two_sided_p(mid, df) / 2
        lo, hi = (mid, hi) if cdf < p else (lo, mid)
    return (lo + hi) / 2


def solve(a: list[list[float]], b: list[float]) -> list[float]:
    """Gaussian elimination with partial pivoting."""
    n = len(a)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(m[r][col]))
        if abs(m[piv][col]) < 1e-12:
            raise ValueError('The design matrix is singular (is one condition empty?).')
        m[col], m[piv] = m[piv], m[col]
        for r in range(n):
            if r != col:
                f = m[r][col] / m[col][col]
                m[r] = [x - f * y for x, y in zip(m[r], m[col])]
    return [m[i][n] / m[i][i] for i in range(n)]


def inverse(a: list[list[float]]) -> list[list[float]]:
    n = len(a)
    cols = [solve(a, [1.0 if i == j else 0.0 for i in range(n)]) for j in range(n)]
    return [[cols[j][i] for j in range(n)] for i in range(n)]


def ols(x: list[list[float]], y: list[float]):
    """Ordinary least squares: coefficients, their standard errors and the residual df."""
    k = len(x[0])
    xtx = [[sum(r[i] * r[j] for r in x) for j in range(k)] for i in range(k)]
    xty = [sum(r[i] * yy for r, yy in zip(x, y)) for i in range(k)]
    beta = solve(xtx, xty)
    resid = [yy - sum(b * v for b, v in zip(beta, r)) for r, yy in zip(x, y)]
    df = len(y) - k
    s2 = sum(e * e for e in resid) / df
    cov = inverse(xtx)
    se = [math.sqrt(s2 * cov[i][i]) for i in range(k)]
    return beta, se, df, math.sqrt(s2)


def mean(xs):
    return sum(xs) / len(xs)


def sd(xs):
    m = mean(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1))


# ---------------------------------------------------------------- the analyses

def read_results(path: str):
    with open(path, newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    usable = [r for r in rows if r.get('pre_total') not in (None, '') and r.get('post_total') not in (None, '')]
    return rows, usable


def ancova(rows) -> None:
    full = [r for r in rows if r['condition'] == 'full']
    view = [r for r in rows if r['condition'] == 'view']
    print(f'Learners with both tests fully scored: {len(rows)} (full {len(full)}, view-only {len(view)})')
    if len(full) < 2 or len(view) < 2:
        print('Too few learners in one condition for the analysis.')
        return
    for name, arm in (('Full DP Lens', full), ('View-only', view)):
        pre = [float(r['pre_total']) for r in arm]
        post = [float(r['post_total']) for r in arm]
        print(f'  {name:13s} pretest {mean(pre):5.2f} (SD {sd(pre):4.2f})   posttest {mean(post):5.2f} (SD {sd(post):4.2f})')

    classes = sorted({r.get('class', '') for r in rows} - {''})
    x, y = [], []
    for r in rows:
        row = [1.0, 1.0 if r['condition'] == 'full' else 0.0, float(r['pre_total'])]
        row += [1.0 if r.get('class') == c else 0.0 for c in classes[1:]]
        x.append(row)
        y.append(float(r['post_total']))
    beta, se, df, _ = ols(x, y)
    diff, s = beta[1], se[1]
    t = diff / s
    p = t_two_sided_p(t, df)
    q = t_quantile(0.975, df)
    print()
    print('ANCOVA: posttest ~ condition + pretest' + (' + class' if len(classes) > 1 else ''))
    print(f'  adjusted difference (full − view-only) = {diff:.2f} points of 21, 95% CI [{diff - q * s:.2f}, {diff + q * s:.2f}]')
    print(f'  t({df}) = {t:.2f}, p = {p:.3f}')

    post_full = [float(r['post_total']) for r in full]
    post_view = [float(r['post_total']) for r in view]
    n1, n2 = len(post_full), len(post_view)
    pooled = math.sqrt(((n1 - 1) * sd(post_full) ** 2 + (n2 - 1) * sd(post_view) ** 2) / (n1 + n2 - 2))
    j = 1 - 3 / (4 * (n1 + n2) - 9)
    g = j * diff / pooled
    se_g = math.sqrt((n1 + n2) / (n1 * n2) + g * g / (2 * (n1 + n2)))
    print(f"  Hedges' g (adjusted difference / pooled posttest SD) = {g:.2f}, 95% CI [{g - 1.96 * se_g:.2f}, {g + 1.96 * se_g:.2f}]")


def kappa(path_a: str, path_b: str) -> None:
    def load(p):
        with open(p, newline='', encoding='utf-8') as f:
            return {(r['learner'], r['phase'], r['item']): r['score'] for r in csv.DictReader(f) if r['score'] != '' and r['answer'].strip() != ''}

    a, b = load(path_a), load(path_b)
    keys = sorted(set(a) & set(b))
    if not keys:
        print('No open answers scored by both raters.')
        return
    cats = ['0', '1', '2']
    n = len(keys)
    agree = sum(a[k] == b[k] for k in keys) / n
    pa = defaultdict(float)
    pb = defaultdict(float)
    for k in keys:
        pa[a[k]] += 1 / n
        pb[b[k]] += 1 / n
    pe = sum(pa[c] * pb[c] for c in cats)
    kap = (agree - pe) / (1 - pe) if pe < 1 else 1.0
    print()
    print(f"Inter-rater reliability on {n} non-blank open answers: agreement {agree:.0%}, Cohen's kappa = {kap:.2f} (target ≥ 0.70)")


def sus(rows) -> None:
    for name in ('full', 'view'):
        xs = [float(r['sus']) for r in rows if r['condition'] == name and r.get('sus') not in (None, '')]
        if xs:
            print(f'  SUS, {name}: mean {mean(xs):.1f} (n = {len(xs)})')


def simulate(n: int, seed: int = 6460) -> None:
    """A synthetic results file with no built-in effect, to try the pipeline. Not data."""
    rng = random.Random(seed)
    w = csv.writer(sys.stdout)
    w.writerow(['learner', 'condition', 'class', 'pre_total', 'post_total', 'sus'])
    for k in range(n):
        skill = rng.gauss(0, 1)
        pre = max(0, min(21, round(7 + 3 * skill + rng.gauss(0, 2))))
        post = max(0, min(21, round(11 + 3 * skill + rng.gauss(0, 2.5))))
        w.writerow([f'synthetic-{k + 1}', 'full' if k % 2 == 0 else 'view', f'class-{k % 3 + 1}', pre, post, round(rng.uniform(55, 85) / 2.5) * 2.5])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('results', nargs='?', help='results CSV exported from the Teacher view')
    ap.add_argument('--rater2', nargs=2, metavar=('RATER_A', 'RATER_B'), help='two item-score CSVs for Cohen’s kappa')
    ap.add_argument('--simulate', type=int, metavar='N', help='print a synthetic results file with N learners and exit')
    args = ap.parse_args()
    if args.simulate:
        simulate(args.simulate)
        return
    if not args.results:
        ap.error('give a results CSV, or --simulate N')
    all_rows, usable = read_results(args.results)
    ancova(usable)
    print()
    print('Secondary')
    sus(all_rows)
    if args.rater2:
        kappa(*args.rater2)


if __name__ == '__main__':
    main()
