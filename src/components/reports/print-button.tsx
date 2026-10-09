"use client";

import { PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the browser print dialog; "Save as PDF" is a destination there. The print stylesheet hides the app chrome (AC-S10-6). */
export function PrintButton() {
  return (
    <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
      <PrinterIcon />
      Print / Save as PDF
    </Button>
  );
}
