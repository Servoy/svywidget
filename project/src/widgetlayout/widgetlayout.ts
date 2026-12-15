
import { Component, SimpleChanges, ChangeDetectionStrategy, ContentChild, TemplateRef, ViewChild, CSP_NONCE, DOCUMENT, inject, input, model, signal, OnDestroy } from '@angular/core';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { ICustomObjectValue, ServoyBaseComponent, ServoyPublicService } from '@servoy/public';
import { GridItemHTMLElement, GridStackOptions, GridStackWidget } from 'gridstack';
import { GridstackComponent, GridstackItemComponent } from 'gridstack/dist/angular';

@Component({
    selector: 'svywidget-widgetlayout',
    templateUrl: './widgetlayout.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: true,
    imports: [NgClass, NgTemplateOutlet, GridstackComponent, GridstackItemComponent]
})
export class Widgetlayout extends ServoyBaseComponent<HTMLDivElement> implements OnDestroy {

    onLayoutChange = input<(e: Event, layout: object) => void>();
    onWidgetClick = input<(e: Event, widgetId: string) => void>();

    editable = input<boolean>(false);
    widgetMargin = input<margin>();
    rowSettings = input<rowSettings>();
    widgets = model<Widget[]>([]);
    styleClass = input<string>('');
    styleClassWidget = input<string>('');
    styleClassWidgetEdit = input<string>('');

    @ViewChild(GridstackComponent) gridComp?: GridstackComponent;

    @ContentChild(TemplateRef, { static: true })
	templateRef!: TemplateRef<unknown>;
    
    private loadedWidgetsMap = new Map<string, Widget>();
    readonly displayWidgets = signal<GridStackWidget[]>([]);
    private widgetBuilder: ReturnType<typeof setTimeout> | null = null;
    private contentResizeObserver: ResizeObserver | null = null;
    private contentResizeDebounce: ReturnType<typeof setTimeout> | null = null;
    readonly widgetItemClass = signal('');
    public gridOptions: GridStackOptions;

    private readonly document = inject(DOCUMENT);
    private readonly servoyPublic = inject(ServoyPublicService);
    private readonly nonce = inject(CSP_NONCE);

    /** Sets the gridstack options, including the responsive column breakpoints. */
    constructor() {
        super();
        this.gridOptions = {
            column: 12,
            minRow: 1,
            nonce: this.nonce ?? undefined,
            float: true,
            animate: false,
            columnOpts: {
                layout: 'compact',
                breakpoints: [{w:576, c:3},{w:768, c:6},{w:992, c:9},{w:1200, c:12}]
            }
        };
    }
    
    /** Initialises the base component. */
    svyOnInit() {
        super.svyOnInit();
    }
    
    /**
     * Reacts to Servoy model changes: schedules a rebuild for new widgets and applies grid settings.
     * @param changes the changed inputs
     */
    svyOnChanges( changes: SimpleChanges ) {
        if(changes) {
            for (const property of Object.keys(changes)) {
                switch (property) {
                    case 'widgets':
                        if(this.hasChangesForRerender(Array.from(this.loadedWidgetsMap.values()), this.widgets())) {
                            if(this.widgetBuilder) {
                                clearTimeout(this.widgetBuilder);
                            }
                            this.widgetBuilder = setTimeout(() => {
                                this.widgetBuilder = null;
                                this.initWidgets();    
                            }, 100);
                        }
                        
                        break;
                    case 'editable':
                        this.applyEditable();
                        break;
                    case 'rowSettings':
                        this.applyRowHeight();
                        break;
                    case 'widgetMargin':
                        this.applyWidgetMargin();
                        break;
                }
            }
        }
        super.svyOnChanges(changes);
    }

    /** Enables or disables moving and resizing, and switches the widget class to its edit variant. */
    private applyEditable() {
        const editable = this.editable();
        this.widgetItemClass.set(editable ? `${this.styleClassWidget()||''} ${this.styleClassWidgetEdit()||''}` : this.styleClassWidget()||'');
        const grid = this.gridComp?.grid;
        if (grid) {
            if (editable) {
                grid.enable();
            } else {
                grid.disable();
            }
        } else {
            this.gridOptions.disableDrag = !editable;
            this.gridOptions.disableResize = !editable;
        }
    }

    /** Applies the configured row height; -1 means automatic height. */
    private applyRowHeight() {
        const rowHeight = this.rowSettings()?.rowHeight == -1 ? 'auto' : this.rowSettings()?.rowHeight;
        const grid = this.gridComp?.grid;
        if (grid) {
            grid.cellHeight(rowHeight);
        } else {
            this.gridOptions.cellHeight = rowHeight;
        }
    }

    /** Applies the configured margin around every widget. */
    private applyWidgetMargin() {
        const margin = this.widgetMargin();
        if (!margin) {
            return;
        }
        const cssMargin = `${margin.top}px ${margin.right}px ${margin.bottom}px ${margin.left}px`;
        const grid = this.gridComp?.grid;
        if (grid) {
            grid.margin(cssMargin);
        } else {
            this.gridOptions.margin = cssMargin;
        }
    }

    /** Hides all shown forms and destroys the grid. */
    ngOnDestroy() {
        super.ngOnDestroy();
        if(this.widgetBuilder) {
            clearTimeout(this.widgetBuilder);
        }
        this.disconnectContentResizeObserver();
        this.removeOnChangeEvents();
        Array.from(this.loadedWidgetsMap.values()).forEach(widget => 
            this.servoyApi().hideForm(widget.form, widget.relationName));
        // Cleanup GridStack instance
        if(this.gridComp?.grid) {
            this.gridComp!.grid!.destroy();
        }
    }

    /** Pushes the current widgets back to Servoy. */
    private notifyChange() {
		this.widgets.set(this.widgets());
	}

    /** Rebuilds the layout: shows the forms, renders the grid items and reports the layout. */
    initWidgets() {
        //Clear UI before triggering hideForm
        this.removeAllWidgets();
            const promises = this.widgets().map(widget => {
                if(!widget.form) {
                    return Promise.resolve(widget);
                }
                if(!widget.id) {
                    widget.id = `${this.servoyApi().getMarkupId()}-${widget.form}-widget`;
                }
                return this.servoyApi().formWillShow(widget.form, widget.relationName).then(() => {
                    const formCache = this.servoyPublic.getFormCacheByName(widget.form);
                    const newWidget: GridStackWidget = {};
                    
                    if (formCache?.absolute) {
                        const cellHeight = this.gridComp!.grid!.getCellHeight();
                        const cellWidth = this.gridComp!.grid!.cellWidth();
                        
                        newWidget.minH = Math.ceil(formCache.size.height / cellHeight);
                        newWidget.minW = Math.ceil(formCache.size.width / cellWidth);
                        newWidget.h = widget.height && widget.height > 0 ? widget.height : newWidget.minH || 1;
                        newWidget.w = widget.width && widget.width > 0 ? widget.width : newWidget.minW || 1;
                    } else {
                        newWidget.h = widget.height && widget.height > 0 ? widget.height : 1;
                        newWidget.w = widget.width && widget.width > 0 ? widget.width : 1;
                    }
                    
                    newWidget.y = widget.posY;
                    newWidget.x = widget.posX;
                    newWidget.id = widget.id;
                    newWidget.sizeToContent = widget.sizeToContent;
                    newWidget.noMove = widget.noMove;
                    newWidget.noResize = widget.noResize;
                    
                    // Store widget with GridStack properties for easy access
                    widget.gridStackWidget = newWidget;
                    this.loadedWidgetsMap.set(widget.id, widget);
                });
            });

            Promise.all(promises).then(() => {
                //This component is OnPush and loadedWidgetsMap was just mutated directly (not
                //through an input), so Angular hasn't rendered the new <gridstack-item> DOM
                //elements yet. Without this, gridComp.grid.getGridItems() below would return 0
                //items and the "wait until content is ready" step would be a no-op, causing us
                //to measure/fit against a grid that doesn't have the widgets' real (dynamic)
                //content in the DOM yet - this was the root cause of widgets sometimes loading
                //with the wrong height after a browser refresh.
                this.refreshDisplayWidgets();
                this.detectChanges();

                this.registerOnChangeEvents();
                
                //Wait until all widget contents in Servoy are rendered (listForms / Aggrid)
                this.waitForWidgetContentReady().then(() => {
                    this.resizeToContentWidgetsToFit();
                    //Trigger resize event so that servoy also knows the correct form sizes
                    setTimeout(() => {
                        window.dispatchEvent(new Event('resize'));
                    }, 100);  
                    
                    const layoutHandler = this.onLayoutChange();
                    if(layoutHandler) {
                        layoutHandler(this.createJSEvent(), this.getCurrentLayout());
                    }

                    //Keep observing content size (dynamic height forms like AGGrid/listforms can
                    //still change height after the initial "stable" check above, e.g. on browser
                    //refresh when the widget's height is not fixed but dynamic).
                    this.observeContentSizeChanges();
                });
            });
    }
    
    /**
     * @return a synthetic click event to hand to the Servoy handlers
     */
    private createJSEvent() {
        const event = this.document.createEvent('MouseEvents');
        event.initMouseEvent('click', false, true, window, 1, 0, 0, 0, 0, false, false, false, false, 0, null);
        return event;
    }

    /**
     * @return a promise that resolves once the widget containers stopped resizing, or after the safety timeout
     */
    private waitForWidgetContentReady(): Promise<void> {
        //Workaround for issue where widgets with dynamic content (like listforms or aggrid) are not fully rendered, in that case gridstack measures wrong height
        return new Promise((resolve) => {
            let resizeTimeout: ReturnType<typeof setTimeout>;
            const items = this.gridComp!.grid!.getGridItems();

            if (items.length === 0) {
                resolve();
                return;
            }

            const finish = () => {
                clearTimeout(resizeTimeout);
                clearTimeout(safetyTimeout);
                resizeObserver.disconnect();
                resolve();
            };

            const resizeObserver = new ResizeObserver(() => {
                clearTimeout(resizeTimeout);
                resizeTimeout = setTimeout(finish, 100); // Wait 100ms after last resize
            });
            
            items.forEach(item => {
                const container = item.querySelector(`#${item.id}-container`);
                if (container) {
                    resizeObserver.observe(container);
                }
            });
            
            // Safety timeout
            const safetyTimeout = setTimeout(finish, 2000);
        });
    }

    /** Refits sizeToContent widgets whenever their content size changes. */
    private observeContentSizeChanges() {
        this.disconnectContentResizeObserver();

        const items = this.gridComp!.grid!.getGridItems();
        if (items.length === 0) {
            return;
        }

        const pendingResizeTargets = new Set<GridItemHTMLElement>();
        this.contentResizeObserver = new ResizeObserver((entries) => {
            entries.forEach(entry => {
                const gridItemEl = entry.target.closest<GridItemHTMLElement>('.grid-stack-item');
                if (gridItemEl) {
                    pendingResizeTargets.add(gridItemEl);
                }
            });
            if (this.contentResizeDebounce) {
                clearTimeout(this.contentResizeDebounce);
            }
            this.contentResizeDebounce = setTimeout(() => {
                this.contentResizeDebounce = null;
                const targets = new Set(pendingResizeTargets);
                pendingResizeTargets.clear();
                targets.forEach(gridItemEl => {
                    const loadedWidget = this.loadedWidgetsMap.get(gridItemEl.id);
                    if(loadedWidget?.sizeToContent) {
                        this.gridComp!.grid!.resizeToContent(gridItemEl);
                    }
                });
                this.updateWidgetRefs(this.getCurrentLayout());
                window.dispatchEvent(new Event('resize'));
            }, 100);
        });

        items.forEach(item => {
            const loadedWidget = this.loadedWidgetsMap.get(item.id);
            if (!loadedWidget?.sizeToContent) {
                return;
            }
            const container = item.querySelector(`#${item.id}-container`);
            if (container) {
                this.contentResizeObserver!.observe(container);
            }
        });
    }

    /** Stops observing content size changes. */
    private disconnectContentResizeObserver() {
        if (this.contentResizeDebounce) {
            clearTimeout(this.contentResizeDebounce);
            this.contentResizeDebounce = null;
        }
        if (this.contentResizeObserver) {
            this.contentResizeObserver.disconnect();
            this.contentResizeObserver = null;
        }
    }

    /**
     * Copies position and size from the grid layout back to the widget models.
     * @param items the current grid layout
     */
    private updateWidgetRefs(items: WidgetLayout[]) {
        items.forEach(item => {
            const matchingWidget = item.id ? this.loadedWidgetsMap.get(item.id) : undefined;
            if(matchingWidget) {
                matchingWidget.posX = item.posX ?? 0;
                matchingWidget.posY = item.posY ?? 0;
                matchingWidget.width = item.width || item.minW || 1;
                matchingWidget.height = item.height || item.minH || 1;
            }
        });

        this.notifyChange();
    }

    /**
     * Forwards a widget click to the onWidgetClick handler.
     * @param e the click event
     * @param widgetId id of the clicked widget
     */
    public onWidgetClickHandler(e: Event, widgetId: string) {
        const handler = this.onWidgetClick();
        if(handler) {
            handler(e, widgetId);
        }
    }

    /**
     * @param renderWidget the rendered gridstack widget
     * @param propertyName property to read from the matching widget model
     * @return the property value, or null when the widget or property is missing
     */
    public getProperty(renderWidget: GridStackWidget, propertyName:string) {
        const matchingWidget = renderWidget.id ? this.loadedWidgetsMap.get(renderWidget.id) : undefined;
		if (matchingWidget && matchingWidget[propertyName]) {
			return matchingWidget[propertyName];
		} else {
			return null;
		}
    }

    // Recompute display widgets signal from the Map for template iteration
    private refreshDisplayWidgets() {
        this.displayWidgets.set(Array.from(this.loadedWidgetsMap.values()).map(widget => widget.gridStackWidget).filter((w): w is GridStackWidget => !!w));
    }

    /** Clears the grid and hides the forms of all loaded widgets. */
    public removeAllWidgets() {
        this.disconnectContentResizeObserver();
        this.removeOnChangeEvents();
        this.gridComp!.grid!.removeAll(true, false);
        this.displayWidgets.set([]);
        this.detectChanges();
        const destroyPromises = Array.from(this.loadedWidgetsMap.values()).map(widget =>
            this.servoyApi().hideForm(widget.form, widget.relationName)
        );
        Promise.all(destroyPromises).then(() => {
            this.loadedWidgetsMap.clear();
            this.refreshDisplayWidgets();
            this.notifyChange();
        });
    }

    /**
     * @return the position and size of every rendered grid item
     */
    public getCurrentLayout():WidgetLayout[] {
        return this.gridComp!.gridstackItems?.map(item => ({
            id: item.options.id,
            posX: item.options.x,
            posY: item.options.y,
            width: item.options.w,
            height: item.options.h,
            minH: item.options.minH,
            minW: item.options.minW,
            noMove: item.options.noMove,
            noResize: item.options.noResize,
            form: this.getProperty(item.el, 'form')
        })) || [];
    }


    /** Resizes the sizeToContent widgets to their content and stores the resulting layout. */
    public resizeToContentWidgetsToFit() {
        this.gridComp!.grid!.getGridItems().forEach(widget => {
            const loadedWidget = this.loadedWidgetsMap.get(widget.id);
            if(loadedWidget?.sizeToContent) {
                this.gridComp!.grid!.resizeToContent(widget);
            }
        })
        this.updateWidgetRefs(this.getCurrentLayout());
    }

    /** Syncs the widget models and notifies onLayoutChange whenever the grid changes. */
    private registerOnChangeEvents() {
        this.gridComp!.grid!.on('change', (e) => {
            this.updateWidgetRefs(this.getCurrentLayout());
            const handler = this.onLayoutChange();
            if(handler) {
                handler(e, this.getCurrentLayout());
            }
        });
    }

    /** Stops listening to grid changes. */
    private removeOnChangeEvents() {
        if(this.gridComp?.grid) {
            this.gridComp!.grid!.off('change');
        }
    }
    
    /**
     * @return true when the two widget lists differ in ids or forms, so a rebuild is needed
     */
    private hasChangesForRerender(objA: WidgetLayout[], objB: WidgetLayout[]): boolean {
        const getIds = (arr: WidgetLayout[]) => arr.map(item => item.id).sort();
        const getForms = (arr: WidgetLayout[]) => arr.map(item => item.form).sort();
        
        const loadedWidgetIds = getIds(objA);
        const loadedWidgetForms = getForms(objA);
        const widgetIds = getIds(objB);
        const widgetForms = getForms(objB);

        if (loadedWidgetIds.length !== widgetIds.length) {
            return true;
        }

        // Check if every element in both sorted arrays are the same
        return !loadedWidgetIds.every((id, index) => id === widgetIds[index]) && !loadedWidgetForms.every((form, index) => form === widgetForms[index]);
    }
}

interface WidgetLayout {
    id?: string;
    form?: unknown;
    minH?: number;
    minW?: number;
    posX?: number;
    posY?: number;
    width?: number;
    height?: number;
    sizeToContent?: boolean;
    noResize?: boolean;
    noMove?: boolean;
}

interface Widget extends ICustomObjectValue {
    id: string;
    form: string;
    relationName: string;
    minH: number;
    minW: number;
    posX: number;
    posY: number;
    width: number;
    height: number;
    wrapperClass: string;
    widgetItemContainerClass: string;
    sizeToContent: boolean;
    noResize: boolean;
    noMove: boolean;
    gridStackWidget?: GridStackWidget;
}

interface margin extends ICustomObjectValue {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

interface rowSettings extends ICustomObjectValue {
    rowHeight: number;
    minRows: number;
    maxRows: number;
}