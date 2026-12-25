import { useState, type ReactNode } from "react";
import type { Photo } from "./model";
import { SearchField } from "./ui";

export function PhotoList<T extends Photo>({
  photos,
  filters,
  related,
  children,
}: {
  photos: T[];
  filters: Record<string, (photo: T) => boolean>;
  related?: (photo: T) => string | undefined;
  children: (photo: T) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const term = query.trim().normalize().toLowerCase();
  const choices = Object.keys(filters).filter(
    (key) =>
      filter === key ||
      (photos.some(filters[key]) && photos.some((p) => !filters[key](p))),
  );
  const visible = photos.filter((photo) => {
    if (filters[filter] && !filters[filter](photo)) return false;
    return (
      !term ||
      [photo.file.name, related?.(photo)].some((name) =>
        name?.normalize().toLowerCase().includes(term),
      )
    );
  });
  const search = photos.length > 5 || query;
  return (
    <>
      {(search || choices.length > 0) && (
        <div className="collection-controls">
          {search && (
            <SearchField
              label="Search filenames"
              value={query}
              onChange={setQuery}
            />
          )}
          {choices.length > 0 && (
            <div
              className="meta-filter"
              role="group"
              aria-label="Filter photos"
            >
              {["All", ...choices].map((key) => (
                <button
                  key={key}
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {key}
                </button>
              ))}
            </div>
          )}
          <span role="status" className="sr-only">
            {visible.length} of {photos.length} photos shown
          </span>
        </div>
      )}
      {visible.map(children)}
      {visible.length === 0 && (
        <div className="empty-search">
          No matching photos.
          <button
            className="text-button"
            onClick={() => {
              setFilter("All");
              setQuery("");
            }}
          >
            Show all photos
          </button>
        </div>
      )}
    </>
  );
}
