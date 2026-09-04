import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ServoyPublicTestingModule } from '@servoy/public';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GridstackComponent } from 'gridstack/dist/angular';

import { Widgetlayout } from './widgetlayout';

@Component({
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'gridstack',
  standalone: true,
  template: '<ng-content></ng-content>'
})
class MockGridstackComponent {
  readonly options = input<unknown>();
  grid = {
    disable: vi.fn(),
    enable: vi.fn(),
    destroy: vi.fn(),
    off: vi.fn()
  };
  gridstackItems = [];
}

@Component({
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'gridstack-item',
  standalone: true,
  template: '<ng-content></ng-content>'
})
class MockGridstackItemComponent {
  readonly options = input<unknown>();
}

describe('Widgetlayout', () => {
  let component: Widgetlayout;
  let fixture: ComponentFixture<Widgetlayout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ Widgetlayout, ServoyPublicTestingModule, MockGridstackComponent, MockGridstackItemComponent ]
    })
    .overrideComponent(Widgetlayout, {
      remove: { imports: [ GridstackComponent ] },
      add: { imports: [ MockGridstackComponent, MockGridstackItemComponent ] }
    })
    .compileComponents();

    fixture = TestBed.createComponent(Widgetlayout);
    component = fixture.componentInstance;
    const servoyApi = {
      getMarkupId: vi.fn().mockReturnValue('markup-id'),
      trustAsHtml: vi.fn(),
      registerComponent: vi.fn(),
      unRegisterComponent: vi.fn(),
      formWillShow: vi.fn().mockResolvedValue(true),
      hideForm: vi.fn().mockResolvedValue(true)
    };
    fixture.componentRef.setInput('servoyApi', servoyApi);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should return a valid native element from getNativeElement()', () => {
    expect(component.getNativeElement()).not.toBeNull();
    expect(component.getNativeElement()).toBeInstanceOf(HTMLElement);
  });
});
