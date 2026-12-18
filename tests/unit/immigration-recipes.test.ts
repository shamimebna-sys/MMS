import { describe, expect, it } from "vitest";
import { journeyCompletionFromSource, journeyStepVisual } from "@/lib/candidate-journey-status";
import {
  IMMIGRATION_RECIPE_SQL_FILTER,
  immigrationRecipeDataType,
  immigrationRecipeFieldRows,
  isImmigrationRecipeSlug,
} from "@/lib/immigration-recipes";

describe("immigration recipes module", () => {
  it("recognizes immigration-recipes slugs and exposes synthetic candidate_documents config", () => {
    expect(isImmigrationRecipeSlug("immigration-recipes")).toBe(true);
    expect(isImmigrationRecipeSlug("immigration_recipes")).toBe(true);
    expect(isImmigrationRecipeSlug("visa-immigrations")).toBe(false);

    expect(immigrationRecipeDataType("list")).toEqual({
      id: 0,
      slug: "immigration-recipes",
      table: "candidate_documents",
      title: "Immigration Recipes",
      synthetic: true,
    });
    expect(immigrationRecipeDataType("form")).toEqual({
      id: 0,
      slug: "immigration-recipes",
      table: "candidate_documents",
      title: "Immigration Recipe",
      synthetic: true,
    });
    expect(IMMIGRATION_RECIPE_SQL_FILTER).toContain("immigration receipt");
    expect(IMMIGRATION_RECIPE_SQL_FILTER).toContain("immigration recipe");
  });

  it("includes File Upload, Issue Type, Status, Issue Date, Expiry Date, and Remarks fields", () => {
    const addFields = immigrationRecipeFieldRows("add");
    expect(addFields.map((f) => f.field)).toEqual([
      "candidate_id",
      "document_type_id",
      "file_path",
      "issue_type",
      "status",
      "issue_date",
      "expire_date",
      "reason",
      "created_by",
    ]);
    expect(addFields.map((f) => f.display_name)).toEqual([
      "Candidate Id",
      "Document Type Id",
      "File Upload",
      "Issue Type",
      "Status",
      "Issue Date",
      "Expiry Date",
      "Remarks",
      "Created By",
    ]);
    const fileField = addFields.find((f) => f.field === "file_path");
    expect(fileField?.type).toBe("file");
  });

  it("tracks immigrationRecipe completion via completionKey in journeyStepVisual", () => {
    const completion = journeyCompletionFromSource({
      medical: true,
      immigrationRecipe: true,
      visa: false,
    });
    expect(completion.immigrationRecipe).toBe(true);
    expect(journeyStepVisual(5, 6, completion, "immigrationRecipe")).toBe("completed");
    expect(journeyStepVisual(6, 6, completion, "visa")).toBe("current");
    expect(journeyStepVisual(5, 5, completion, "immigrationRecipe")).toBe("current");
  });
});
