import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  Button,
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  InputClear,
  InputGroup,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  Separator,
} from "./index";

afterEach(() => {
  cleanup();
});

describe("ui/Button", () => {
  it("renders a button with data-slot and invokes onClick", () => {
    const onClick = vi.fn();
    render(() => (
      <Button variant="primary" size="md" onClick={onClick}>
        Upload Volume
      </Button>
    ));

    const button = screen.getByRole("button", { name: "Upload Volume" });
    expect(button.getAttribute("data-slot")).toBe("button");

    fireEvent.click(button);
    flush();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("ignores clicks when disabled", () => {
    const onClick = vi.fn();
    render(() => (
      <Button disabled onClick={onClick}>
        Locked
      </Button>
    ));

    const button = screen.getByRole("button", { name: "Locked" });
    expect(button.hasAttribute("data-disabled")).toBe(true);
    fireEvent.click(button);
    flush();
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("ui/Field & Input", () => {
  it("connects label and description and clears filled text via InputClear", () => {
    const [title, setTitle] = createSignal("One Piece Vol. 1");

    render(() => (
      <Field name="volume-title">
        <FieldLabel>Volume Title</FieldLabel>
        <InputGroup>
          <Input value={title()} onValueChange={setTitle} />
          <InputClear aria-label="Clear title">x</InputClear>
        </InputGroup>
        <FieldDescription>Private to your library.</FieldDescription>
      </Field>
    ));

    const input = screen.getByLabelText("Volume Title") as HTMLInputElement;
    expect(input.value).toBe("One Piece Vol. 1");
    expect(input.getAttribute("data-slot")).toBe("input");

    const clearButton = screen.getByRole("button", { name: "Clear title" });
    fireEvent.click(clearButton);
    flush();

    expect(title()).toBe("");
    expect(input.value).toBe("");
  });
});

describe("ui/Dialog", () => {
  it("opens from DialogTrigger and closes from DialogClose", () => {
    render(() => (
      <Dialog>
        <DialogTrigger>New Volume</DialogTrigger>
        <DialogBackdrop />
        <DialogContent>
          <DialogTitle>Upload Manga</DialogTitle>
          <DialogDescription>Drop a PDF to convert pages to WebP.</DialogDescription>
          <DialogClose>Done</DialogClose>
        </DialogContent>
      </Dialog>
    ));

    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "New Volume" }));
    flush();

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();
    expect(screen.getByText("Upload Manga")).toBeTruthy();
    expect(screen.getByText("Drop a PDF to convert pages to WebP.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    flush();

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("ui/Menu", () => {
  it("opens from MenuTrigger and fires onAction when an item is selected", () => {
    const onAction = vi.fn();

    render(() => (
      <Menu onAction={onAction}>
        <MenuTrigger>Chapter Actions</MenuTrigger>
        <MenuContent>
          <MenuItem value="rename">Rename</MenuItem>
          <MenuSeparator />
          <MenuItem value="delete">Delete</MenuItem>
        </MenuContent>
      </Menu>
    ));

    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Chapter Actions" }));
    flush();

    expect(screen.getByRole("menu")).toBeTruthy();
    const renameItem = screen.getByRole("menuitem", { name: "Rename" });
    fireEvent.click(renameItem);
    flush();

    expect(onAction).toHaveBeenCalledWith("rename", expect.any(Object));
  });
});

describe("ui/Separator", () => {
  it("renders semantic and decorative separators", () => {
    render(() => (
      <div>
        <Separator orientation="vertical" />
        <Separator decorative />
      </div>
    ));

    const separator = screen.getByRole("separator");
    expect(separator.getAttribute("aria-orientation")).toBe("vertical");
    expect(separator.getAttribute("data-orientation")).toBe("vertical");
  });
});
