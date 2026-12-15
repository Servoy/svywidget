import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ServoyPublicTestingModule } from '@servoy/public';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Widgetlayout } from './widgetlayout';

const isBrowser = typeof window !== 'undefined' && typeof (window as unknown as Record<string, unknown>).__vitest_browser__ !== 'undefined';

describe.runIf(isBrowser)('Widgetlayout (browser)', () => {
  let fixture: ComponentFixture<Widgetlayout>;
  let component: Widgetlayout;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Widgetlayout, ServoyPublicTestingModule]
    }).compileComponents();

    fixture = TestBed.createComponent(Widgetlayout);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('servoyApi', {
      getMarkupId: vi.fn().mockReturnValue('markup-id'),
      trustAsHtml: vi.fn(),
      registerComponent: vi.fn(),
      unRegisterComponent: vi.fn(),
      formWillShow: vi.fn().mockResolvedValue(true),
      hideForm: vi.fn().mockResolvedValue(true)
    });
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should render a real gridstack element', () => {
    expect(component.getNativeElement()).toBeInstanceOf(HTMLElement);
    expect(fixture.nativeElement.querySelector('.grid-stack')).not.toBeNull();
  });
});
