export type PromptLayer = "contract" | "context" | "methodology" | "skill-index";
export interface PromptBlockMeta {
    layer: PromptLayer;
    label: string;
    summary: string;
    condition?: string;
    parent?: string;
    editable?: true;
}
export declare const PROMPT_LAYER_LABELS: Readonly<Record<PromptLayer, string>>;
export declare const PROMPT_BLOCKS: Readonly<Record<string, PromptBlockMeta>>;
export interface PromptSegment {
    blockId: string | null;
    layer: PromptLayer | "separator";
    text: string;
    parent?: string;
}
export declare function promptBlockMeta(id: string): PromptBlockMeta | undefined;
