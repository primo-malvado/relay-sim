import { TestBed } from '@angular/core/testing';
import { ArrayDialog } from './array-dialog';

describe('ArrayDialog', () => {
  function open(resizing: boolean) {
    const fixture = TestBed.createComponent(ArrayDialog);
    fixture.componentRef.setInput('kind', 'lamp');
    fixture.componentRef.setInput('resizing', resizing);
    fixture.componentRef.setInput('indexes', '0, 1');
    fixture.detectChanges();
    return fixture;
  }

  it('updates the indexes as they are typed and applies them', () => {
    const fixture = open(false);
    const element = fixture.nativeElement as HTMLElement;
    let applied = 0;
    fixture.componentInstance.apply.subscribe(() => applied++);
    expect(element.querySelector('h2')!.textContent).toContain('Lamp array');
    const field = element.querySelector('#array-indexes') as HTMLInputElement;
    expect(field.value).toBe('0, 1');
    field.value = '0, 3, 7';
    field.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.indexes()).toBe('0, 3, 7');
    const buttons = [...element.querySelectorAll('button')];
    expect(buttons[1].textContent).toContain('Add array');
    buttons[1].click();
    expect(applied).toBe(1);
  });

  it('says what happens to connections when an array is resized', () => {
    const element = open(true).nativeElement as HTMLElement;
    expect(element.textContent).toContain('removed indexes are deleted');
    expect(element.querySelectorAll('button')[1].textContent).toContain('Apply');
  });
});
