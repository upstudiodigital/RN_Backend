import { Controller, Get, Inject, Req } from "@nestjs/common";
import {
  RequirePermissions,
  type SessionRequest,
} from "../../identity/identity.contract";
import { OperationalOverview } from "../infrastructure/operational-overview";

@Controller("overview")
@RequirePermissions("admin:access")
export class OperationalOverviewController {
  constructor(
    @Inject(OperationalOverview) private readonly overview: OperationalOverview,
  ) {}

  @Get()
  read(@Req() request: SessionRequest) {
    return this.overview.read(request.identity!.user.permissions);
  }
}
