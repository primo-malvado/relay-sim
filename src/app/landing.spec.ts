import { TestBed } from '@angular/core/testing';
import { Landing } from './landing';

describe('Landing', () => {
  it('links the four steps, in order, to their examples in the editor', async () => {
    await TestBed.configureTestingModule({ imports: [Landing] }).compileComponents();
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('h1').length).toBe(1);
    expect(element.querySelectorAll('.features li').length).toBe(5);
    // The features come before the examples, and the relay computer is featured.
    expect(element.querySelector('.features')!.compareDocumentPosition(element.querySelector('.steps')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([...element.querySelectorAll('.featured a')].map((a) => a.getAttribute('href'))).toEqual([
      'editor/?example=cpu-fibonacci', 'examples/cpu-fibonacci/',
    ]);
    const steps = [...element.querySelectorAll('.step')];
    expect(steps.map((step) => step.querySelector('h3')?.textContent)).toEqual([
      'A relay switches a lamp', 'Logic gates from relays', 'Memory: a latch', 'A counter',
    ]);
    expect(steps.map((step) => step.querySelector('a')?.getAttribute('href'))).toEqual([
      'editor/?example=relay-lamp', 'editor/?example=logic-gates', 'editor/?example=latch-memory', 'editor/?example=counter',
    ]);
    expect(element.querySelector('.empty-editor a')?.getAttribute('href')).toBe('editor/');
  });

  it('counts which link was clicked in GoatCounter, and does nothing when GoatCounter is not loaded', async () => {
    await TestBed.configureTestingModule({ imports: [Landing] }).compileComponents();
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.addEventListener('click', (event) => event.preventDefault());
    const win = window as { goatcounter?: unknown };

    expect(() => element.querySelector<HTMLElement>('.empty-editor a')!.click()).not.toThrow();
    const count = vi.fn();
    win.goatcounter = { count };
    try {
      element.querySelectorAll<HTMLElement>('.step a')[3].click();
      element.querySelector<HTMLElement>('.empty-editor a')!.click();
      expect(count.mock.calls).toEqual([[{ path: 'example-counter', event: true }], [{ path: 'editor-empty', event: true }]]);
    } finally {
      delete win.goatcounter;
    }
  });
});
