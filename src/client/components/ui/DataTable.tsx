import type { ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../../lib/cx.ts";

export type Column<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  /** The first column at this width or wider. Below it, the column is hidden. */
  from?: "sm" | "md" | "lg" | "xl";
  align?: "right";
  grow?: boolean;
};
type Props<T> = {
  label: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  /** Makes the whole row a link. `linkText` names it for assistive technology. */
  href: (row: T) => string;
  linkText: (row: T) => string;
};
const show = {
  sm: "hidden sm:table-cell",
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
};

export function DataTable<T>({ label, rows, columns, rowKey, href, linkText }: Props<T>) {
  const cellClass = (column: Column<T>) =>
    cx(
      column.from && show[column.from],
      column.align === "right" && "text-right",
      column.grow && "w-full max-w-0",
    );
  // The link has to sit in a column that is visible at every width.
  const linkColumn = columns.findIndex((column) => !column.from);
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{label}</caption>
      <thead>
        <tr className="border-b border-line text-left text-xs text-fg-3">
          {columns.map((column) => (
            <th
              key={column.header}
              scope="col"
              className={cx("px-3 py-2 font-normal first:pl-4 last:pr-4", cellClass(column))}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={rowKey(row)}
            className="relative border-b border-line transition-colors last:border-0 hover:bg-raised has-focus-visible:bg-raised"
          >
            {columns.map((column, i) => (
              <td
                key={column.header}
                className={cx(
                  "px-3 py-3 whitespace-nowrap first:pl-4 last:pr-4 compact:py-1.5",
                  cellClass(column),
                )}
              >
                {i === linkColumn && (
                  <Link
                    to={href(row)}
                    aria-label={linkText(row)}
                    className="absolute inset-0 outline-offset-[-2px]"
                  />
                )}
                {column.cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
