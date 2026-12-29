# ILM Administrator User Interface

> This repository is part of the open source project ILM. You can find more information about the project at the [ILM](https://github.com/OmniTrustILM/ilm) repository, including the contribution guide.

Administrator User Interface or commonly called as Admin UI consists of the administrative web interface where various administrative tasks can be performed on top of the platform by the administrators.

### Details of objects

The links and pages are constructed in a way to make the navigation between the pages easier. To view the details of any object the user can simply click on the name to be redirected to the detailed view.

### Icons and tooltips

For the ease of understanding and usage, the icons are added with tooltip to understand the actions it provides when needed.

### Operations

Bulk operations can be performed on most of the objects from their list page. To perform any operation on a single object (for example - a connector), the user can do it either from the list page or the details page.

For more information, please refer to the [ILM documentation](https://docs.otilm.com).

### Generating API Types

This section provides a guide on how to generate typeScript tlasses for DTOs and APIs from the OpenAPI specification, including some required customizations

#### Step 1: Generate TypeScript Data Transfer Objects (DTOs)

To generate TypeScript Data Transfer Objects (DTOs) from the OpenAPI specification, use the following command. This command will generate the types and format the generated files using Prettier.

```sh
npm run generate-types
```

#### Step 2: Fix Type Errors in Generated Code

Sometimes, you may encounter type errors in the generated code, such as:

```sh
Type 'PaginationRequestDto' is not assignable to type 'string | number | boolean | (string | number | boolean)[]'.ts(2322)
(property) 'paginationRequestDto': PaginationRequestDto
```

Original generated code:

```sh
const query: HttpQuery = { // required parameters are used directly since they are already checked by throwIfNullOrUndefined
    'paginationRequestDto': paginationRequestDto,
};
```

Updated code to fix the type error:

```sh
const query: HttpQuery = {};
if (paginationRequestDto != null) {
    Object.assign(query, paginationRequestDto);
}
```

This change ensures that paginationRequestDto is only assigned to query if it is not null or undefined, avoiding the type error.

#### Step 3: Manually Add BaseAttributeContentDto to DataAttribute Interface

Currently, when OpenAPI model types are generated, the BaseAttributeContentDto gets removed from the `DataAttribute` interface. This issue arises due to internal library problem generating hierarchical (inheritance) types.

Update interface DataAttribute as following

```sh
interface DataAttribute {
    # Add the following property to DataAttribute interface
    /**
     * Content of the Attribute
     * @type {Array<BaseAttributeContentDto>}
     * @memberof DataAttribute
     */
    content?: Array<BaseAttributeContentDto>;
}
```

Make sure to manually add the content property back to the DataAttribute interface after generating the types.

Do not forget to import BaseAttributeContentDto

```sh
import type {
    AttributeCallback,
    AttributeContentType,
    AttributeType,
    BaseAttributeConstraint, # Add this import
    DataAttributeProperties,
} from './';
```

#### Contact address in the generated headers

The core spec publishes `info@otilm.com` as `info.contact.email`, but the ILM support address is `ilm@omnitrust.com`. `npm run generate-types` and `generate-types-local` therefore run `scripts/set-openapi-contact.mjs` after the generator, which rewrites the `Contact:` line across the generated core tree. Remove the script and its two hooks once the core spec publishes the correct address itself. The utils tree is deliberately left alone — see below.

#### API version file and the header template override

The generator stamps the spec's `info.version` into the header of every file it writes, so a version bump alone used to rewrite every generated file and bury the real API changes in a review. The core generator keys (`typescript-rxjs-local` and `typescript-rxjs-remote`) therefore load `openapi-generator/core.yaml`, which:

- points `templateDir` at `openapi-generator/templates`, whose `licenseInfo.mustache` is the stock `typescript-rxjs` header minus the `The version of the OpenAPI document:` line;
- renders `openapi-generator/templates/API_VERSION.mustache` as a supporting file, so the spec version lands once, in `src/types/openapi/API_VERSION`, taken from the same spec the client was generated from.

A version-only regeneration now changes `API_VERSION` and nothing else; `.openapi-generator/FILES` already lists it. `.openapi-generator/VERSION` still records the generator version.

`npm run check:openapi-generation` proves this: it generates the fixture in `scripts/fixtures/openapi-version-churn` with the pinned generator and the same post-processing and formatting as `generate-types-local`, and fails unless a version bump changes only `API_VERSION`, an identical rerun changes nothing, and a schema change still reaches the model. It needs Java and runs in CI whenever the generator configuration changes.

Removing the version line from the existing core tree was a one-time, mechanical cleanup. An open regeneration branch cut before it should be rebased onto it and regenerated, rather than having its headers merged by hand, so its diff shrinks to the real API changes.

#### Utils service types and remaining CZERTAINLY branding

`npm run generate-types-utils` regenerates `src/types/openapi/utils` from the spec configured as `typescript-rxjs-utils` in `openapitools.json`. **That command does not currently work:** the utils spec is not published anywhere reachable. It used to be served from `https://api.czertainly.com/utils/main/utils-service.yaml`, which is now permanently dead, and the ILM location it will move to — `https://api.otilm.com/utils/main/utils-service.yaml`, already configured as the `inputSpec` — is not published yet. `utils-service` CI still pushes its spec to the retired `CZERTAINLY/CZERTAINLY-Interface-Documentation` repo instead of `OmniTrustILM/interface-documentation`, so both URLs return 404 until that is re-pointed.

Because the tree cannot be regenerated, the headers under `src/types/openapi/utils` have been hand-edited to the `ILM Utils Service API` / `ilm@omnitrust.com` branding as an interim measure. These edits will be overwritten the next time regeneration works — the durable fix is the upstream `utils-service` rebrand, tracked under the platform rebrand epic [OmniTrustILM/ilm#108](https://github.com/OmniTrustILM/ilm/issues/108). Once that lands and the spec republishes, regeneration restores the same branding and the manual edit becomes moot.

## Docker container

Admin Web Interface is provided as a Docker container. Use the `docker pull hub.omnitrustregistry.com/ilm/frontend-administrator:tagname` to pull the required image from the repository. It can be configured using the following environment variables:

| Variable     | Description                                            | Required                                      | Default value    |
| ------------ | ------------------------------------------------------ | --------------------------------------------- | ---------------- |
| `BASE_URL`   | URL Path of the frontend application                   | ![](https://img.shields.io/badge/-NO-red.svg) | `/administrator` |
| `API_URL`    | URL Path of the ILM API for the web application        | ![](https://img.shields.io/badge/-NO-red.svg) | `/api`           |
| `LOGIN_URL`  | URL Path of the login page                             | ![](https://img.shields.io/badge/-NO-red.svg) | `/login`         |
| `LOGOUT_URL` | URL Path of the logout page                            | ![](https://img.shields.io/badge/-NO-red.svg) | `/logout`        |

## Helm chart

The Helm chart is in [`deploy/charts/fe-administrator`](deploy/charts/fe-administrator/README.md) and is published as `oci://hub.omnitrustregistry.com/ilm-helm/fe-administrator`. A change of the chart needs a `-develop` version in its `Chart.yaml`, see [Helm chart versioning](https://github.com/OmniTrustILM/.github/blob/main/CONTRIBUTING.md#helm-chart-versioning). A merge to `main` publishes that version.

## Release

A release publishes the image and the chart with the same version, here `X.Y.Z`:

1. Open a pull request from the branch `release/X.Y.Z`. The chart test accepts a release version only from a branch whose name starts with `release`. Set the version in:
    - `package.json` and `package-lock.json`
    - `version` and `appVersion` in `deploy/charts/fe-administrator/Chart.yaml`
    - `image.tag` in `deploy/charts/fe-administrator/values.yaml` and in the parameter table of the chart's `README.md`
2. After the merge, create the GitHub release with the tag `X.Y.Z` on the merge commit. The tag publishes the image and the chart.

To release only a changed chart, set just its `version` to `X.Y.Z-N`, for example `2.21.0-1`, in a pull request from `release/X.Y.Z-N`, and tag the merge commit `X.Y.Z-N`. The tag also builds an image `X.Y.Z-N` from that commit and moves the image tag `latest` to it, including application changes on `main` that are not released yet.
