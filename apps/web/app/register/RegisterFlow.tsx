/*
 * Copyright 2026 DigiX Lab
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

"use client";

import { useSearchParams, useRouter } from "next/navigation";
import ChoiceView from "./ChoiceView";
import TenantRegistrationForm from "./TenantRegistrationForm";
import AccountRequestForm from "./AccountRequestForm";

export default function RegisterFlow() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const type = searchParams.get("type");

  if (type === "tenant") {
    return <TenantRegistrationForm onBackToChoice={() => router.push("/register")} />;
  }

  if (type === "join") {
    return <AccountRequestForm onBack={() => router.push("/register")} />;
  }

  return (
    <ChoiceView
      onSelectTenant={() => router.push("/register?type=tenant")}
      onSelectJoin={() => router.push("/register?type=join")}
    />
  );
}
