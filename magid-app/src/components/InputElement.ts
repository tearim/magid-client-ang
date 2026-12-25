import { Component, computed, effect, input } from '@angular/core';
import { parseMagidCss, type DetachedElementResponse, type MagidStyle } from '@magiden/client-core';
import { useMagidStore, useMagidStoreApi } from '../store/magidStore';
import { useDebounce } from '../hooks/useDebounce';
import { useImpliedClasses } from '../hooks/useImpliedClasses';
import { useId } from '../hooks/useId';
import { MagidStyleDirective } from '../lib/magidStyle';

// Single source of truth: the input-types this element draws (its template has one case for each). Add new input
// types here and there only.
export const INPUT_TYPES = ['text', 'number', 'text-area', 'checkbox'];

// A field of the story (a detached `input`): its value is the store's userInputs[name], and an async one sends
// `update-symbol` once the player has stopped typing for half a second. Its host is rct's wrapper span.
@Component({
  selector: 'span[magidInputElement]',
  imports: [MagidStyleDirective],
  host: { class: 'magid-input-wrapper' },
  template: `
    @if (data()['input-label']; as label) {
      <label [attr.for]="id">{{ label }}</label>
    }
    @switch (inputType()) {
      @case ('text') {
        <input [id]="id" [attr.name]="fieldName()" type="text" [value]="value()" [attr.value]="value()" [attr.class]="className()"
               [magidStyle]="style()" (input)="handleChange($any($event.target).value)" />
      }
      @case ('number') {
        <input [id]="id" [attr.name]="fieldName()" type="number" [value]="value()" [attr.value]="value()" [attr.class]="className()"
               [magidStyle]="style()" (input)="handleChange($any($event.target).value)" />
      }
      @case ('text-area') {
        <!-- type="text-area": several lines; Enter starts a new line, it doesn't send -->
        <textarea [id]="id" [attr.name]="fieldName()" [value]="value()" [defaultValue]="value()" [attr.class]="className()"
                  [magidStyle]="style()" (input)="handleChange($any($event.target).value)"></textarea>
      }
      @case ('checkbox') {
        <input [id]="id" [attr.name]="fieldName()" type="checkbox" [checked]="value() === 'true'" [attr.checked]="initialChecked()" [attr.class]="className()"
               [magidStyle]="style()" (change)="handleChange($any($event.target).checked ? 'true' : 'false')" />
      }
    }
  `,
})
export class InputElement {
  // React writes the `checked` attribute once, from the first value, and then only sets the property; so does this one
  // (a story's CSS may select input[checked]).
  private firstChecked: boolean | undefined;
  protected readonly initialChecked = computed(() => {
    this.firstChecked ??= this.value() === 'true';
    return this.firstChecked ? '' : null;
  });
  readonly data = input.required<DetachedElementResponse>();
  protected readonly id = useId();
  private readonly storeApi = useMagidStoreApi();
  private readonly name = computed(() => this.data()['input-name'] ?? '');
  private readonly userInputs = useMagidStore((s) => s.userInputs);
  protected readonly value = computed(() => this.userInputs()[this.name()] ?? '');
  private readonly debouncedValue = useDebounce(this.value, 500);
  private readonly inputClass = useImpliedClasses(() => this.data().class);
  protected readonly inputType = computed(() => this.data()['input-type'] ?? 'text');
  private readonly isAsync = computed(() => (this.data()['input-async'] ?? '').toLowerCase() === 'true');
  protected readonly fieldName = computed(() => `user-input-${this.name()}`);
  protected readonly className = computed(() => ['magid-input-element', this.inputClass()].filter(Boolean).join(' '));
  protected readonly style = computed((): MagidStyle | undefined => {
    const css = this.data().css;
    return css ? parseMagidCss(css) : undefined;
  });

  constructor() {
    let firstRun = true;
    effect(() => {
      const debounced = this.debouncedValue();
      const isAsync = this.isAsync();
      if (firstRun) {
        firstRun = false;
        return;
      }
      // Only trigger the command if it's async AND the debounced value actually changed
      if (isAsync && debounced) {
        void this.storeApi.getState().sendCommand('update-symbol');
      }
    });
  }

  protected handleChange(newValue: string): void {
    this.storeApi.getState().setUserInput(this.name(), newValue);
  }
}
