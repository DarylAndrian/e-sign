import { fireEvent, render, screen } from "@testing-library/react";
import { Files } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import { EmptyState, Toast } from "@/components/Feedback";
import { Button, Dialog, FieldLabel, Input } from "@/components/ui/primitives";

describe("shared form primitives", () => {
  it("associates a visible label with its input", () => {
    render(
      <div>
        <FieldLabel htmlFor="document-title">Document title</FieldLabel>
        <Input id="document-title" />
      </div>,
    );

    expect(screen.getByRole("textbox", { name: "Document title" })).toBeVisible();
  });

  it("keeps a disabled button out of the action flow", () => {
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Create link</Button>);

    fireEvent.click(screen.getByRole("button", { name: "Create link" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("dialog primitive", () => {
  it("provides dialog semantics and an accessible close action", () => {
    render(
      <Dialog open onOpenChange={() => undefined} title="Upload a PDF" description="Choose a PDF document.">
        <p>Upload content</p>
      </Dialog>,
    );

    expect(screen.getByRole("dialog", { name: "Upload a PDF" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Close dialog" })).toBeVisible();
  });
});

describe("feedback primitives", () => {
  it("announces toast feedback without stealing focus", () => {
    render(<Toast message="Copied to clipboard" />);
    expect(screen.getByRole("status")).toHaveTextContent("Copied to clipboard");
  });

  it("renders a reusable empty state action", () => {
    render(<EmptyState icon={Files} title="No documents yet" description="Upload a PDF to begin." action={<Button>Upload PDF</Button>} />);
    expect(screen.getByRole("heading", { name: "No documents yet" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Upload PDF" })).toBeVisible();
  });
});
