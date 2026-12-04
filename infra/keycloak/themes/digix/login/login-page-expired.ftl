<#--
  Copyright 2026 DigiX Lab

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
-->

<#import "template.ftl" as layout>
<@layout.registrationLayout; section>
<#if section = "header">
  ${msg("pageExpiredTitle")}
<#elseif section = "form">
  <div class="view-in">
    <h1 class="title">${msg("pageExpiredTitle")}</h1>
    <p class="lead">${msg("pageExpiredMsg1")}</p>
    <a id="loginRestartLink" href="${url.loginRestartFlowUrl}" class="btn">
      <span class="label">${msg("doClickHere")}</span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>
  </div>
</#if>
</@layout.registrationLayout>
