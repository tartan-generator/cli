type TreeNode<T> = { value: string; children: T[] };

export function renderTree<T extends TreeNode<T>>(
    node: T,
    transform?: undefined,
    renderChars?: {
        branch: string;
        lastBranch: string;
        buffer: string;
        lastBuffer: string;
    },
    parent?: T,
): string[];
export function renderTree<T>(
    node: T,
    transform: (node: T, parent?: T) => TreeNode<T>,
    renderChars?: {
        branch: string;
        lastBranch: string;
        buffer: string;
        lastBuffer: string;
    },
    parent?: T,
): string[];
export function renderTree<T>(
    node: T,
    transform?: (node: T, parent?: T) => TreeNode<T>,
    renderChars: {
        branch: string;
        lastBranch: string;
        buffer: string;
        lastBuffer: string;
    } = {
        branch: "├── ",
        lastBranch: "└── ",
        buffer: "│   ",
        lastBuffer: "    ",
    },
    parent?: T,
): string[] {
    const t = transform ?? ((a) => a as unknown as TreeNode<T>);
    const transformed: TreeNode<T> = t(node, parent);
    const values: string[] = [transformed.value];
    const children: string[][] = transformed.children.map((child) =>
        renderTree(child, t, renderChars, node),
    );

    children.forEach((child, i) => {
        const last: boolean = i === children.length - 1;
        values.push(
            (last ? renderChars.lastBranch : renderChars.branch) + child[0],
        );
        values.push(
            ...child
                .slice(1)
                .map(
                    (val) =>
                        (last ? renderChars.lastBuffer : renderChars.buffer) +
                        val,
                ),
        );
    });

    return values;
}
