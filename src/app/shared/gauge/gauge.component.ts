import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-gauge',
  standalone: true,
  template: `
    <div class="gauge" [style.--accent]="color()">
      <svg viewBox="0 0 120 120" class="ring" aria-hidden="true">
        <circle cx="60" cy="60" r="52" class="track" />
        <circle
          cx="60"
          cy="60"
          r="52"
          class="fill"
          [style.stroke-dasharray]="circumference"
          [style.stroke-dashoffset]="dashOffset()"
        />
      </svg>
      <div class="value-wrap">
        <span class="value">{{ displayValue() }}</span>
        <span class="unit">{{ unit() }}</span>
      </div>
      <div class="label">{{ label() }}</div>
      <div class="bar">
        <div class="bar-fill" [style.width.%]="pct()"></div>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .gauge {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 14px 12px 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      min-width: 0;
      position: relative;
      overflow: hidden;
    }
    .ring {
      width: 96px;
      height: 96px;
      transform: rotate(-135deg);
    }
    .track {
      fill: none;
      stroke: var(--surface-2);
      stroke-width: 10;
      stroke-dasharray: 245 327;
      stroke-linecap: round;
    }
    .fill {
      fill: none;
      stroke: var(--accent, var(--accent-color));
      stroke-width: 10;
      stroke-linecap: round;
      transition: stroke-dashoffset 300ms var(--ease);
      filter: drop-shadow(0 0 4px color-mix(in srgb, var(--accent) 60%, transparent));
    }
    .value-wrap {
      position: absolute;
      top: 38px;
      left: 0; right: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      line-height: 1;
      pointer-events: none;
    }
    .value {
      font-size: 22px;
      font-weight: 700;
      color: var(--text);
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }
    .unit {
      margin-top: 4px;
      font-size: 10px;
      color: var(--text-muted);
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .label {
      margin-top: 2px;
      font-size: 12px;
      color: var(--text-muted);
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .bar {
      width: 100%;
      height: 3px;
      background: var(--surface-2);
      border-radius: 99px;
      margin-top: 6px;
      overflow: hidden;
    }
    .bar-fill {
      height: 100%;
      background: var(--accent, var(--accent-color));
      border-radius: 99px;
      transition: width 300ms var(--ease);
    }
  `,
})
export class GaugeComponent {
  label = input.required<string>();
  value = input<number | null>(null);
  unit = input('');
  min = input(0);
  max = input(100);
  color = input('var(--accent-color)');

  // 270-degree arc: circumference 2*pi*52 = 326.7, visible arc = 270/360 = 245
  readonly circumference = 326.7;
  private readonly arc = 245;

  readonly pct = computed(() => {
    const v = this.value();
    if (v === null || v === undefined) return 0;
    const min = this.min();
    const max = this.max();
    const range = max - min || 1;
    return Math.max(0, Math.min(100, ((v - min) / range) * 100));
  });

  readonly dashOffset = computed(() => {
    const p = this.pct() / 100;
    // dasharray "245 327" so offset 245 = empty, 0 = full
    return this.arc - p * this.arc;
  });

  readonly displayValue = computed(() => {
    const v = this.value();
    if (v === null || v === undefined) return '--';
    // show integer when sensible
    return Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1);
  });
}
