import { Component, ContentChildren, forwardRef, ElementRef, Input, QueryList, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ServoyApiTesting, ServoyPublicService, ServoyPublicServiceTestingImpl, ServoyPublicTestingModule } from '@servoy/public';
import { GridStackWidget } from 'gridstack';
import { GridstackComponent, GridstackItemComponent } from 'gridstack/dist/angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Widgetlayout } from './widgetlayout';

@Component({
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: 'gridstack-item',
    template: '<ng-content></ng-content>'
})
class MockGridstackItemComponent {
    @Input() options: GridStackWidget = {};
    readonly el: HTMLElement = inject(ElementRef).nativeElement;
}

@Component({
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: 'gridstack',
    template: '<ng-content></ng-content>',
    providers: [{ provide: GridstackComponent, useExisting: forwardRef(() => MockGridstackComponent) }]
})
class MockGridstackComponent {
    @Input() options: unknown;
    @ContentChildren(MockGridstackItemComponent) gridstackItems?: QueryList<MockGridstackItemComponent>;
    changeHandler?: (e: Event) => void;
    private readonly host: HTMLElement = inject(ElementRef).nativeElement;
    readonly grid = {
        enable: vi.fn(),
        disable: vi.fn(),
        destroy: vi.fn(),
        removeAll: vi.fn(),
        cellHeight: vi.fn(),
        margin: vi.fn(),
        resizeToContent: vi.fn(),
        getCellHeight: vi.fn().mockReturnValue(10),
        cellWidth: vi.fn().mockReturnValue(10),
        getGridItems: vi.fn(() => Array.from(this.host.querySelectorAll<HTMLElement>('.grid-stack-item'))),
        on: vi.fn((_event: string, handler: (e: Event) => void) => this.changeHandler = handler),
        off: vi.fn()
    };
}

/** ResizeObserver stand-in: jsdom has none, and the tests decide when content resizes. */
class FakeResizeObserver {
    static instances: FakeResizeObserver[] = [];
    readonly observed: Element[] = [];
    disconnected = false;

    constructor(private readonly callback: ResizeObserverCallback) {
        FakeResizeObserver.instances.push(this);
    }

    observe(target: Element) {
        this.observed.push(target);
    }

    disconnect() {
        this.disconnected = true;
    }

    /**
     * Reports a size change for the given elements.
     * @param targets the elements that resized
     */
    resize(...targets: Element[]) {
        this.callback(targets.map(target => ({ target }) as ResizeObserverEntry), this as unknown as ResizeObserver);
    }
}

describe('Widgetlayout', () => {
    let fixture: ComponentFixture<Widgetlayout>;
    let component: Widgetlayout;
    let servoyApi: ServoyApiTesting;
    let gridstack: MockGridstackComponent;
    let originalResizeObserver: typeof ResizeObserver;

    const widget = (id: string, extra: Record<string, unknown> = {}) =>
        ({ id, form: id, relationName: null, posX: 0, posY: 0, width: 2, height: 3, ...extra });

    /**
     * Creates the component with the given inputs and renders it.
     * @param inputs input values to set before the first render
     */
    function createComponent(inputs: Record<string, unknown> = {}) {
        fixture = TestBed.createComponent(Widgetlayout);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', servoyApi);
        for (const [name, value] of Object.entries(inputs)) {
            fixture.componentRef.setInput(name, value);
        }
        fixture.detectChanges();
        gridstack = fixture.debugElement.query(By.directive(MockGridstackComponent)).componentInstance;
    }

    /**
     * Renders the widgets and runs the debounced rebuild until the layout is reported.
     * @param widgets the widgets to show
     */
    async function loadWidgets(widgets: unknown[]) {
        fixture.componentRef.setInput('widgets', widgets);
        fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(100);
        await vi.advanceTimersByTimeAsync(2000);
    }

    const renderedItems = () => Array.from(fixture.nativeElement.querySelectorAll('gridstack-item')) as HTMLElement[];

    beforeEach(async () => {
        vi.useFakeTimers();
        originalResizeObserver = globalThis.ResizeObserver;
        globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
        FakeResizeObserver.instances = [];
        // jsdom rejects initMouseEvent with the test window, so hand out a plain event instead
        vi.spyOn(document, 'createEvent').mockReturnValue(Object.assign(new Event('click'), { initMouseEvent: vi.fn() }));
        servoyApi = new ServoyApiTesting();

        await TestBed.configureTestingModule({
            imports: [Widgetlayout, ServoyPublicTestingModule]
        }).overrideComponent(Widgetlayout, {
            remove: { imports: [GridstackComponent, GridstackItemComponent] },
            add: { imports: [MockGridstackComponent, MockGridstackItemComponent] }
        }).compileComponents();
    });

    afterEach(() => {
        globalThis.ResizeObserver = originalResizeObserver;
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('should create', () => {
        createComponent();
        expect(component).toBeTruthy();
    });

    it('should return a valid native element from getNativeElement()', () => {
        createComponent();
        expect(component.getNativeElement()).not.toBeNull();
        expect(component.getNativeElement()).toBeInstanceOf(HTMLElement);
    });

    it('renders a grid item per widget with a form and shows their forms', async () => {
        const formWillShow = vi.spyOn(servoyApi, 'formWillShow');
        createComponent();

        await loadWidgets([widget('a'), widget('b'), widget('empty', { form: null })]);

        expect(renderedItems().map(item => item.id)).toEqual(['a', 'b']);
        expect(formWillShow).toHaveBeenCalledWith('a', null);
        expect(formWillShow).toHaveBeenCalledWith('b', null);
        expect(formWillShow).toHaveBeenCalledTimes(2);
    });

    it('generates an id for a widget without one', async () => {
        createComponent();

        await loadWidgets([widget('a', { id: undefined })]);

        expect(renderedItems()[0].id).toBe('testid-a-widget');
    });

    it('debounces widget changes into one rebuild', async () => {
        const formWillShow = vi.spyOn(servoyApi, 'formWillShow');
        createComponent();

        fixture.componentRef.setInput('widgets', [widget('a')]);
        fixture.detectChanges();
        fixture.componentRef.setInput('widgets', [widget('a'), widget('b')]);
        fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(100);

        expect(formWillShow).toHaveBeenCalledTimes(2);
    });

    it('does not rebuild when the same widgets are pushed again', async () => {
        createComponent();
        await loadWidgets([widget('a')]);
        const formWillShow = vi.spyOn(servoyApi, 'formWillShow');

        await loadWidgets([widget('a')]);

        expect(formWillShow).not.toHaveBeenCalled();
    });

    it('derives the minimum size of an absolute form from the cell size', async () => {
        const servoyPublic = TestBed.inject(ServoyPublicService) as ServoyPublicServiceTestingImpl;
        servoyPublic.addForm('a', { absolute: true, size: { width: 100, height: 55 } } as never);
        createComponent();

        await loadWidgets([widget('a', { width: 0, height: 0 })]);

        expect(component.getCurrentLayout()[0]).toMatchObject({ id: 'a', minW: 10, minH: 6, width: 10, height: 6 });
    });

    it('uses the widget size and position for a responsive form', async () => {
        const servoyPublic = TestBed.inject(ServoyPublicService) as ServoyPublicServiceTestingImpl;
        servoyPublic.addForm('a', { absolute: false } as never);
        createComponent();

        await loadWidgets([widget('a', { posX: 4, posY: 1 })]);

        expect(component.getCurrentLayout()[0]).toMatchObject({ id: 'a', posX: 4, posY: 1, width: 2, height: 3, form: 'a' });
    });

    it('reports the layout to onLayoutChange once the content is ready', async () => {
        const onLayoutChange = vi.fn();
        createComponent({ onLayoutChange });

        await loadWidgets([widget('a')]);

        expect(onLayoutChange).toHaveBeenCalledWith(expect.any(Event), [expect.objectContaining({ id: 'a', form: 'a' })]);
    });

    it('waits until the widget content stops resizing before reporting the layout', async () => {
        const onLayoutChange = vi.fn();
        createComponent({ onLayoutChange });
        fixture.componentRef.setInput('widgets', [widget('a')]);
        fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(100);

        const contentReady = FakeResizeObserver.instances[0];
        contentReady.resize(contentReady.observed[0]);
        await vi.advanceTimersByTimeAsync(99);
        expect(onLayoutChange).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(onLayoutChange).toHaveBeenCalled();
        expect(contentReady.disconnected).toBe(true);
    });

    it('resizes only sizeToContent widgets to their content', async () => {
        createComponent();

        await loadWidgets([widget('a', { sizeToContent: true }), widget('b')]);

        const [a] = renderedItems();
        expect(gridstack.grid.resizeToContent).toHaveBeenCalledTimes(1);
        expect(gridstack.grid.resizeToContent).toHaveBeenCalledWith(a);
    });

    it('refits a sizeToContent widget when its content resizes later', async () => {
        createComponent();
        await loadWidgets([widget('a', { sizeToContent: true }), widget('b')]);
        gridstack.grid.resizeToContent.mockClear();

        const contentObserver = FakeResizeObserver.instances.at(-1)!;
        const [a] = renderedItems();
        expect(contentObserver.observed).toEqual([a.querySelector('#a-container')]);

        contentObserver.resize(a.querySelector('#a-container')!);
        await vi.advanceTimersByTimeAsync(100);

        expect(gridstack.grid.resizeToContent).toHaveBeenCalledWith(a);
    });

    it('syncs the widget models and notifies onLayoutChange when the grid changes', async () => {
        const onLayoutChange = vi.fn();
        createComponent({ onLayoutChange });
        await loadWidgets([widget('a')]);
        onLayoutChange.mockClear();

        gridstack.gridstackItems!.first.options = { ...gridstack.gridstackItems!.first.options, x: 5, y: 7, w: 4, h: 2 };
        const change = new Event('change');
        gridstack.changeHandler!(change);

        expect(component.widgets()[0]).toMatchObject({ posX: 5, posY: 7, width: 4, height: 2 });
        expect(onLayoutChange).toHaveBeenCalledWith(change, [expect.objectContaining({ id: 'a', posX: 5, posY: 7 })]);
    });

    it('forwards a widget click to onWidgetClick', async () => {
        const onWidgetClick = vi.fn();
        createComponent({ onWidgetClick });
        await loadWidgets([widget('a')]);

        (fixture.nativeElement.querySelector('#a-container') as HTMLElement).click();

        expect(onWidgetClick).toHaveBeenCalledWith(expect.any(Event), 'a');
    });

    it('applies the widget container class of each widget', async () => {
        createComponent();

        await loadWidgets([widget('a', { widgetItemContainerClass: 'card' })]);

        expect(fixture.nativeElement.querySelector('#a-container').classList).toContain('card');
    });

    it('passes the initial editable state, row height and margin to the grid options', () => {
        createComponent({ editable: false, rowSettings: { rowHeight: 40 }, widgetMargin: { top: 1, right: 2, bottom: 3, left: 4 } });

        expect(gridstack.options).toMatchObject({ disableDrag: true, disableResize: true, cellHeight: 40, margin: '1px 2px 3px 4px' });
    });

    it('uses automatic row height for a row height of -1', () => {
        createComponent({ rowSettings: { rowHeight: -1 } });

        expect(gridstack.options).toMatchObject({ cellHeight: 'auto' });
    });

    it('enables and disables the grid when editable changes', () => {
        createComponent({ editable: false, styleClassWidget: 'widget', styleClassWidgetEdit: 'editing' });
        expect(component.widgetItemClass()).toBe('widget');

        fixture.componentRef.setInput('editable', true);
        fixture.detectChanges();
        expect(gridstack.grid.enable).toHaveBeenCalled();
        expect(component.widgetItemClass()).toBe('widget editing');

        fixture.componentRef.setInput('editable', false);
        fixture.detectChanges();
        expect(gridstack.grid.disable).toHaveBeenCalled();
        expect(component.widgetItemClass()).toBe('widget');
    });

    it('updates the row height and margin of a running grid', () => {
        createComponent();

        fixture.componentRef.setInput('rowSettings', { rowHeight: -1 });
        fixture.componentRef.setInput('widgetMargin', { top: 5, right: 5, bottom: 5, left: 5 });
        fixture.detectChanges();

        expect(gridstack.grid.cellHeight).toHaveBeenCalledWith('auto');
        expect(gridstack.grid.margin).toHaveBeenCalledWith('5px 5px 5px 5px');
    });

    it('removeAllWidgets clears the grid and hides the forms', async () => {
        const hideForm = vi.spyOn(servoyApi, 'hideForm');
        createComponent();
        await loadWidgets([widget('a')]);

        component.removeAllWidgets();
        fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(0);

        expect(gridstack.grid.removeAll).toHaveBeenCalledWith(true, false);
        expect(hideForm).toHaveBeenCalledWith('a', null);
        expect(renderedItems()).toEqual([]);
    });

    it('hides the forms and destroys the grid on destroy', async () => {
        const hideForm = vi.spyOn(servoyApi, 'hideForm');
        createComponent();
        await loadWidgets([widget('a')]);
        const grid = gridstack.grid;

        fixture.destroy();

        expect(hideForm).toHaveBeenCalledWith('a', null);
        expect(grid.off).toHaveBeenCalledWith('change');
        expect(grid.destroy).toHaveBeenCalled();
    });
});
